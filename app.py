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


@app.on_event("startup")
def on_startup():
    init_db()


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


def normalize_phone(phone: str) -> str:
    digits = "".join(ch for ch in phone if ch.isdigit())
    if len(digits) == 11 and digits.startswith("8"):
        digits = "7" + digits[1:]
    return digits


@app.get("/favicon.ico")
def favicon():
    return FileResponse(STATIC_DIR / "favicon.svg", media_type="image/svg+xml")


@app.get("/")
@app.get("/index.html")
def index_page():
    return FileResponse(BASE_DIR / "index.html")


@app.get("/admin")
@app.get("/admin.html")
def admin_page():
    return FileResponse(BASE_DIR / "admin.html")


@app.get("/api/services")
def list_services(category: str | None = None):
    conn = get_connection()
    if category and category != "Все":
        rows = conn.execute(
            "SELECT * FROM services WHERE category = ? ORDER BY id", (category,)
        ).fetchall()
    else:
        rows = conn.execute("SELECT * FROM services ORDER BY id").fetchall()
    conn.close()
    return [dict(r) for r in rows]


@app.get("/api/doctors")
def list_doctors():
    conn = get_connection()
    rows = conn.execute("SELECT * FROM doctors ORDER BY id").fetchall()
    conn.close()
    return [dict(r) for r in rows]


@app.get("/api/slots")
def get_doctor_slots(doctor_id: int, appointment_date: str):
    try:
        dt = datetime.strptime(appointment_date, "%Y-%m-%d").date()
    except ValueError:
        raise HTTPException(status_code=400, detail="Неверный формат даты (нужно YYYY-MM-DD)")

    conn = get_connection()
    doctor = conn.execute("SELECT * FROM doctors WHERE id = ?", (doctor_id,)).fetchone()
    if not doctor:
        conn.close()
        raise HTTPException(status_code=404, detail="Врач не найден")

    work_days = [int(d) for d in doctor["work_days"].split(",") if d.strip().isdigit()]
    if dt.weekday() not in work_days:
        conn.close()
        return {"working": False, "slots": []}

    booked_rows = conn.execute(
        """SELECT appointment_time FROM appointments
           WHERE doctor_id = ? AND appointment_date = ? AND status != 'отменена'""",
        (doctor_id, appointment_date),
    ).fetchall()
    booked_times = {row["appointment_time"] for row in booked_rows}
    conn.close()

    slots = []
    for hour in range(doctor["start_hour"], doctor["end_hour"]):
        for minute in ("00", "30"):
            t = f"{hour:02d}:{minute}"
            slots.append({"time": t, "available": t not in booked_times})

    return {"working": True, "slots": slots}


@app.post("/api/appointments")
def create_appointment(data: AppointmentCreate):
    if not data.owner_name.strip() or not data.phone.strip() or not data.pet_name.strip():
        raise HTTPException(status_code=400, detail="Заполните имя, телефон и кличку питомца")

    conn = get_connection()
    cur = conn.cursor()

    # Проверяем, что слот ещё свободен
    exists = cur.execute(
        """SELECT id FROM appointments
           WHERE doctor_id = ? AND appointment_date = ? AND appointment_time = ? AND status != 'отменена'""",
        (data.doctor_id, data.appointment_date, data.appointment_time),
    ).fetchone()
    if exists:
        conn.close()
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
    conn.close()
    return {"id": new_id, "message": "Запись успешно создана"}


@app.post("/api/auth/register")
def register_user(data: RegisterRequest):
    login = data.login.strip().lower()
    if len(login) < 3 or len(data.password) < 4 or not data.full_name.strip() or not data.phone.strip():
        raise HTTPException(status_code=400, detail="Логин от 3 символов, пароль от 4 символов, заполните имя и телефон")

    conn = get_connection()
    cur = conn.cursor()
    exists = cur.execute("SELECT id FROM users WHERE login = ?", (login,)).fetchone()
    if exists:
        conn.close()
        raise HTTPException(status_code=409, detail="Пользователь с таким логином уже существует")

    cur.execute(
        "INSERT INTO users (login, password_hash, full_name, phone) VALUES (?, ?, ?, ?)",
        (login, hash_password(data.password), data.full_name.strip(), data.phone.strip()),
    )
    user_id = cur.lastrowid
    conn.commit()
    conn.close()
    return {
        "user": {
            "id": user_id,
            "login": login,
            "full_name": data.full_name.strip(),
            "phone": data.phone.strip(),
        }
    }


@app.post("/api/auth/login")
def login_user(data: LoginRequest):
    login = data.login.strip().lower()
    conn = get_connection()
    user = conn.execute(
        "SELECT id, login, full_name, phone, password_hash FROM users WHERE login = ?",
        (login,),
    ).fetchone()
    conn.close()

    if not user or user["password_hash"] != hash_password(data.password):
        raise HTTPException(status_code=401, detail="Неверный логин или пароль")

    return {
        "user": {
            "id": user["id"],
            "login": user["login"],
            "full_name": user["full_name"],
            "phone": user["phone"],
        }
    }


@app.get("/api/appointments/recent")
def list_recent_appointments():
    conn = get_connection()
    rows = conn.execute(
        """SELECT a.*, d.full_name AS doctor_name, s.name AS service_name, s.price AS service_price
           FROM appointments a
           JOIN doctors d ON d.id = a.doctor_id
           JOIN services s ON s.id = a.service_id
           ORDER BY a.appointment_date DESC, a.appointment_time DESC
           LIMIT 10"""
    ).fetchall()
    conn.close()
    return [dict(r) for r in rows]


@app.get("/api/appointments/by-phone")
def find_appointments_by_phone(phone: str = Query(..., min_length=5)):
    target = normalize_phone(phone)
    conn = get_connection()
    rows = conn.execute(
        """SELECT a.*, d.full_name AS doctor_name, s.name AS service_name, s.price AS service_price
           FROM appointments a
           JOIN doctors d ON d.id = a.doctor_id
           JOIN services s ON s.id = a.service_id
           ORDER BY a.appointment_date DESC, a.appointment_time DESC"""
    ).fetchall()
    conn.close()

    result = [dict(r) for r in rows if normalize_phone(r["phone"]) == target]
    return result


@app.post("/api/appointments/{appointment_id}/cancel")
def cancel_by_client(appointment_id: int, phone: str = Query(...)):
    target = normalize_phone(phone)
    conn = get_connection()
    row = conn.execute("SELECT * FROM appointments WHERE id = ?", (appointment_id,)).fetchone()
    if not row or normalize_phone(row["phone"]) != target:
        conn.close()
        raise HTTPException(status_code=404, detail="Запись не найдена")

    conn.execute("UPDATE appointments SET status = 'отменена' WHERE id = ?", (appointment_id,))
    conn.commit()
    conn.close()
    return {"message": "Запись отменена"}


@app.get("/api/admin/appointments")
def admin_list_appointments(password: str = Query(...)):
    if password != ADMIN_PASSWORD:
        raise HTTPException(status_code=403, detail="Неверный пароль администратора")

    conn = get_connection()
    rows = conn.execute(
        """SELECT a.*, d.full_name AS doctor_name, s.name AS service_name, s.price AS service_price
           FROM appointments a
           JOIN doctors d ON d.id = a.doctor_id
           JOIN services s ON s.id = a.service_id
           ORDER BY a.appointment_date DESC, a.appointment_time DESC"""
    ).fetchall()
    conn.close()
    return [dict(r) for r in rows]


@app.patch("/api/admin/appointments/{appointment_id}")
def admin_update_status(appointment_id: int, data: StatusUpdate):
    if data.password != ADMIN_PASSWORD:
        raise HTTPException(status_code=403, detail="Неверный пароль администратора")

    allowed = {"новая", "подтверждена", "завершена", "отменена"}
    if data.status not in allowed:
        raise HTTPException(status_code=400, detail="Недопустимый статус")

    conn = get_connection()
    conn.execute("UPDATE appointments SET status = ? WHERE id = ?", (data.status, appointment_id))
    conn.commit()
    conn.close()
    return {"message": "Статус обновлён"}


@app.patch("/api/admin/doctors/{doctor_id}/schedule")
def admin_update_schedule(doctor_id: int, data: ScheduleUpdate):
    if data.password != ADMIN_PASSWORD:
        raise HTTPException(status_code=403, detail="Неверный пароль администратора")

    if not (6 <= data.start_hour < data.end_hour <= 22):
        raise HTTPException(status_code=400, detail="Некорректные часы работы")

    conn = get_connection()
    conn.execute(
        "UPDATE doctors SET work_days = ?, start_hour = ?, end_hour = ? WHERE id = ?",
        (data.work_days, data.start_hour, data.end_hour, doctor_id),
    )
    conn.commit()
    conn.close()
    return {"message": "Расписание обновлено"}
