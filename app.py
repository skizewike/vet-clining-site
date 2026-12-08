import logging
import re
import sqlite3
from datetime import datetime
from pathlib import Path

from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from database import get_connection, hash_password, init_db

app = FastAPI(title="ВетКлиника Добрые Лапы")

BASE_DIR = Path(__file__).parent
STATIC_DIR = BASE_DIR / "static"
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")

# Простой пароль для учебной админ-панели
ADMIN_PASSWORD = "admin123"

# Настройка логирования событий (регистрация, вход, записи, ошибки БД)
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    handlers=[
        logging.FileHandler(BASE_DIR / "vetclinic.log", encoding="utf-8"),
        logging.StreamHandler(),
    ],
)
logger = logging.getLogger("vetclinic")

LOGIN_PATTERN = re.compile(r"^[a-zA-Z0-9_.-]{3,32}$")
SQL_INJECTION_PATTERN = re.compile(
    r"(--|;|/\*|\*/|\b(union|select|drop|delete|insert|update|alter|exec)\b)",
    re.IGNORECASE,
)


@app.on_event("startup")
def start_application():
    init_db()
    logger.info("Сервер ВетКлиники запущен, база данных инициализирована")


class AppointmentCreate(BaseModel):
    doctor_id: int
    service_id: int
    appointment_date: str
    appointment_time: str
    owner_name: str
    phone: str
    pet_name: str
    pet_type: str
    comment: str = ""


class StatusUpdate(BaseModel):
    status: str
    password: str


class ScheduleUpdate(BaseModel):
    work_days: str
    start_hour: int
    end_hour: int
    password: str


class RegisterRequest(BaseModel):
    login: str
    password: str
    full_name: str
    phone: str


class LoginRequest(BaseModel):
    login: str
    password: str


def normalize_phone_number(phone: str) -> str:
    digits = "".join(ch for ch in phone if ch.isdigit())
    if len(digits) == 11 and digits.startswith("8"):
        digits = "7" + digits[1:]
    return digits


def check_for_sql_injection(field_name: str, value: str):
    """Дополнительная проверка пользовательского ввода (поверх параметризованных SQL-запросов)."""
    if value and SQL_INJECTION_PATTERN.search(value):
        logger.warning("Заблокирована подозрительная строка (возможная SQL-инъекция) в поле '%s': %r", field_name, value)
        raise HTTPException(
            status_code=400,
            detail=f"Поле «{field_name}» содержит недопустимые символы",
        )


@app.get("/favicon.ico")
def get_favicon():
    return FileResponse(STATIC_DIR / "favicon.svg", media_type="image/svg+xml")


@app.get("/")
@app.get("/index.html")
def get_index_page():
    return FileResponse(BASE_DIR / "index.html")


@app.get("/admin")
@app.get("/admin.html")
def get_admin_page():
    return FileResponse(BASE_DIR / "admin.html")


@app.get("/api/services")
def get_services_list(category: str | None = None):
    conn = get_connection()
    try:
        if category and category != "Все":
            rows = conn.execute(
                "SELECT * FROM services WHERE category = ? ORDER BY id", (category,)
            ).fetchall()
        else:
            rows = conn.execute("SELECT * FROM services ORDER BY id").fetchall()
        return [dict(r) for r in rows]
    except sqlite3.Error as err:
        logger.error("Ошибка чтения списка услуг: %s", err)
        raise HTTPException(status_code=500, detail="Не удалось загрузить список услуг")
    finally:
        conn.close()


@app.get("/api/doctors")
def get_doctors_list():
    conn = get_connection()
    try:
        rows = conn.execute("SELECT * FROM doctors ORDER BY id").fetchall()
        return [dict(r) for r in rows]
    except sqlite3.Error as err:
        logger.error("Ошибка чтения списка врачей: %s", err)
        raise HTTPException(status_code=500, detail="Не удалось загрузить список врачей")
    finally:
        conn.close()


@app.get("/api/slots")
def get_available_slots(doctor_id: int, appointment_date: str):
    try:
        dt = datetime.strptime(appointment_date, "%Y-%m-%d").date()
    except ValueError:
        raise HTTPException(status_code=400, detail="Неверный формат даты (нужно YYYY-MM-DD)")

    conn = get_connection()
    try:
        doctor = conn.execute("SELECT * FROM doctors WHERE id = ?", (doctor_id,)).fetchone()
        if not doctor:
            raise HTTPException(status_code=404, detail="Врач не найден")

        work_days = [int(d) for d in doctor["work_days"].split(",") if d.strip().isdigit()]
        if dt.weekday() not in work_days:
            return {"working": False, "slots": []}

        booked_rows = conn.execute(
            """SELECT appointment_time FROM appointments
               WHERE doctor_id = ? AND appointment_date = ? AND status != 'отменена'""",
            (doctor_id, appointment_date),
        ).fetchall()
        booked_times = {row["appointment_time"] for row in booked_rows}

        slots = []
        for hour in range(doctor["start_hour"], doctor["end_hour"]):
            for minute in ("00", "30"):
                t = f"{hour:02d}:{minute}"
                slots.append({"time": t, "available": t not in booked_times})

        return {"working": True, "slots": slots}
    except sqlite3.Error as err:
        logger.error("Ошибка расчёта слотов для врача %s: %s", doctor_id, err)
        raise HTTPException(status_code=500, detail="Ошибка загрузки расписания")
    finally:
        conn.close()


@app.post("/api/appointments")
def create_new_appointment(data: AppointmentCreate):
    if not data.owner_name.strip() or not data.phone.strip() or not data.pet_name.strip():
        raise HTTPException(status_code=400, detail="Заполните имя, телефон и кличку питомца")

    check_for_sql_injection("Ваше имя", data.owner_name)
    check_for_sql_injection("Кличка питомца", data.pet_name)
    check_for_sql_injection("Комментарий", data.comment)

    conn = get_connection()
    try:
        cur = conn.cursor()
        exists = cur.execute(
            """SELECT id FROM appointments
               WHERE doctor_id = ? AND appointment_date = ? AND appointment_time = ? AND status != 'отменена'""",
            (data.doctor_id, data.appointment_date, data.appointment_time),
        ).fetchone()
        if exists:
            raise HTTPException(status_code=409, detail="Это время уже занято, выберите другое")

        created_at = datetime.now().strftime("%Y-%m-%d %H:%M")
        cur.execute(
            """INSERT INTO appointments
               (doctor_id, service_id, appointment_date, appointment_time, owner_name, phone, pet_name, pet_type, comment, status, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'новая', ?)""",
            (
                data.doctor_id,
                data.service_id,
                data.appointment_date,
                data.appointment_time,
                data.owner_name.strip(),
                data.phone.strip(),
                data.pet_name.strip(),
                data.pet_type.strip(),
                data.comment.strip(),
                created_at,
            ),
        )
        new_id = cur.lastrowid
        conn.commit()
        logger.info(
            "Создана запись #%s: врач=%s, дата=%s %s, клиент=%s",
            new_id,
            data.doctor_id,
            data.appointment_date,
            data.appointment_time,
            data.owner_name.strip(),
        )
        return {"id": new_id, "message": "Запись успешно создана"}
    except HTTPException:
        raise
    except sqlite3.Error as err:
        conn.rollback()
        logger.error("Ошибка сохранения записи в БД: %s", err)
        raise HTTPException(status_code=500, detail="Не удалось сохранить запись, попробуйте позже")
    finally:
        conn.close()


@app.post("/api/auth/register")
def register_new_user(data: RegisterRequest):
    login = data.login.strip().lower()
    full_name = data.full_name.strip()
    phone = data.phone.strip()

    check_for_sql_injection("Логин", login)
    check_for_sql_injection("Имя", full_name)
    check_for_sql_injection("Телефон", phone)

    if not LOGIN_PATTERN.match(login):
        logger.warning("Отклонена регистрация: некорректный логин %r", login)
        raise HTTPException(
            status_code=400,
            detail="Логин должен содержать 3–32 символа (латинские буквы, цифры, точка, дефис или _)",
        )
    if len(data.password) < 4 or not full_name or not phone:
        raise HTTPException(status_code=400, detail="Пароль от 4 символов, заполните имя и телефон")

    conn = get_connection()
    try:
        cur = conn.cursor()
        exists = cur.execute("SELECT id FROM users WHERE login = ?", (login,)).fetchone()
        if exists:
            logger.info("Попытка повторной регистрации существующего логина: %s", login)
            raise HTTPException(status_code=409, detail="Пользователь с таким логином уже существует")

        cur.execute(
            "INSERT INTO users (login, password_hash, full_name, phone) VALUES (?, ?, ?, ?)",
            (login, hash_password(data.password), full_name, phone),
        )
        user_id = cur.lastrowid
        conn.commit()
        logger.info("Зарегистрирован новый пользователь: id=%s, login=%s", user_id, login)
        return {
            "user": {
                "id": user_id,
                "login": login,
                "full_name": full_name,
                "phone": phone,
            }
        }
    except HTTPException:
        raise
    except sqlite3.Error as err:
        conn.rollback()
        logger.error("Ошибка БД при регистрации пользователя %s: %s", login, err)
        raise HTTPException(status_code=500, detail="Ошибка регистрации, попробуйте позже")
    finally:
        conn.close()


@app.post("/api/auth/login")
def login_existing_user(data: LoginRequest):
    login = data.login.strip().lower()
    check_for_sql_injection("Логин", login)

    conn = get_connection()
    try:
        user = conn.execute(
            "SELECT id, login, full_name, phone, password_hash FROM users WHERE login = ?",
            (login,),
        ).fetchone()
    except sqlite3.Error as err:
        logger.error("Ошибка БД при входе пользователя %s: %s", login, err)
        raise HTTPException(status_code=500, detail="Ошибка проверки учётных данных")
    finally:
        conn.close()

    if not user or user["password_hash"] != hash_password(data.password):
        logger.warning("Неудачная попытка входа для логина: %s", login)
        raise HTTPException(status_code=401, detail="Неверный логин или пароль")

    logger.info("Успешный вход пользователя: %s", login)
    return {
        "user": {
            "id": user["id"],
            "login": user["login"],
            "full_name": user["full_name"],
            "phone": user["phone"],
        }
    }


@app.get("/api/appointments/recent")
def get_recent_appointments():
    conn = get_connection()
    try:
        rows = conn.execute(
            """SELECT a.*, d.full_name AS doctor_name, s.name AS service_name, s.price AS service_price
               FROM appointments a
               JOIN doctors d ON d.id = a.doctor_id
               JOIN services s ON s.id = a.service_id
               ORDER BY a.appointment_date DESC, a.appointment_time DESC
               LIMIT 10"""
        ).fetchall()
        return [dict(r) for r in rows]
    except sqlite3.Error as err:
        logger.error("Ошибка загрузки последних записей: %s", err)
        raise HTTPException(status_code=500, detail="Не удалось загрузить записи")
    finally:
        conn.close()


@app.get("/api/appointments/by-phone")
def find_appointments_by_phone(phone: str = Query(..., min_length=5)):
    target = normalize_phone_number(phone)
    conn = get_connection()
    try:
        rows = conn.execute(
            """SELECT a.*, d.full_name AS doctor_name, s.name AS service_name, s.price AS service_price
               FROM appointments a
               JOIN doctors d ON d.id = a.doctor_id
               JOIN services s ON s.id = a.service_id
               ORDER BY a.appointment_date DESC, a.appointment_time DESC"""
        ).fetchall()
        return [dict(r) for r in rows if normalize_phone_number(r["phone"]) == target]
    except sqlite3.Error as err:
        logger.error("Ошибка поиска записей по телефону: %s", err)
        raise HTTPException(status_code=500, detail="Ошибка поиска записей")
    finally:
        conn.close()


@app.post("/api/appointments/{appointment_id}/cancel")
def cancel_appointment_by_client(appointment_id: int, phone: str = Query(...)):
    target = normalize_phone_number(phone)
    conn = get_connection()
    try:
        row = conn.execute("SELECT * FROM appointments WHERE id = ?", (appointment_id,)).fetchone()
        if not row or normalize_phone_number(row["phone"]) != target:
            raise HTTPException(status_code=404, detail="Запись не найдена")

        conn.execute("UPDATE appointments SET status = 'отменена' WHERE id = ?", (appointment_id,))
        conn.commit()
        logger.info("Запись #%s отменена клиентом", appointment_id)
        return {"message": "Запись отменена"}
    except HTTPException:
        raise
    except sqlite3.Error as err:
        conn.rollback()
        logger.error("Ошибка отмены записи #%s: %s", appointment_id, err)
        raise HTTPException(status_code=500, detail="Не удалось отменить запись")
    finally:
        conn.close()


@app.get("/api/admin/appointments")
def get_all_appointments_for_admin(password: str = Query(...)):
    if password != ADMIN_PASSWORD:
        logger.warning("Неверный пароль при попытке входа в админ-панель")
        raise HTTPException(status_code=403, detail="Неверный пароль администратора")

    conn = get_connection()
    try:
        rows = conn.execute(
            """SELECT a.*, d.full_name AS doctor_name, s.name AS service_name, s.price AS service_price
               FROM appointments a
               JOIN doctors d ON d.id = a.doctor_id
               JOIN services s ON s.id = a.service_id
               ORDER BY a.appointment_date DESC, a.appointment_time DESC"""
        ).fetchall()
        return [dict(r) for r in rows]
    except sqlite3.Error as err:
        logger.error("Ошибка чтения записей в админ-панели: %s", err)
        raise HTTPException(status_code=500, detail="Ошибка загрузки заявок")
    finally:
        conn.close()


@app.patch("/api/admin/appointments/{appointment_id}")
def update_appointment_status_for_admin(appointment_id: int, data: StatusUpdate):
    if data.password != ADMIN_PASSWORD:
        raise HTTPException(status_code=403, detail="Неверный пароль администратора")

    allowed = {"новая", "подтверждена", "завершена", "отменена"}
    if data.status not in allowed:
        raise HTTPException(status_code=400, detail="Недопустимый статус")

    conn = get_connection()
    try:
        conn.execute("UPDATE appointments SET status = ? WHERE id = ?", (data.status, appointment_id))
        conn.commit()
        logger.info("Администратор изменил статус записи #%s на '%s'", appointment_id, data.status)
        return {"message": "Статус обновлён"}
    except sqlite3.Error as err:
        conn.rollback()
        logger.error("Ошибка обновления статуса записи #%s: %s", appointment_id, err)
        raise HTTPException(status_code=500, detail="Не удалось обновить статус")
    finally:
        conn.close()


@app.patch("/api/admin/doctors/{doctor_id}/schedule")
def update_doctor_schedule_for_admin(doctor_id: int, data: ScheduleUpdate):
    if data.password != ADMIN_PASSWORD:
        raise HTTPException(status_code=403, detail="Неверный пароль администратора")

    if not (6 <= data.start_hour < data.end_hour <= 22):
        raise HTTPException(status_code=400, detail="Некорректные часы работы")

    conn = get_connection()
    try:
        conn.execute(
            "UPDATE doctors SET work_days = ?, start_hour = ?, end_hour = ? WHERE id = ?",
            (data.work_days, data.start_hour, data.end_hour, doctor_id),
        )
        conn.commit()
        logger.info("Администратор обновил график врача #%s", doctor_id)
        return {"message": "Расписание обновлено"}
    except sqlite3.Error as err:
        conn.rollback()
        logger.error("Ошибка обновления расписания врача #%s: %s", doctor_id, err)
        raise HTTPException(status_code=500, detail="Не удалось обновить расписание")
    finally:
        conn.close()
