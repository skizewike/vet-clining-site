import hashlib
import os
import sqlite3
from datetime import date, timedelta
from pathlib import Path

BASE_DIR = Path(__file__).parent
DB_PATH = BASE_DIR / "vetclinic.db" if os.access(BASE_DIR, os.W_OK) else Path("/tmp/vetclinic.db")


def hash_password(password: str) -> str:
    return hashlib.sha256(password.encode("utf-8")).hexdigest()


def get_connection():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    conn = get_connection()
    cur = conn.cursor()

    cur.execute("""
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            login TEXT NOT NULL UNIQUE,
            password_hash TEXT NOT NULL,
            full_name TEXT NOT NULL,
            phone TEXT NOT NULL
        )
    """)

    cur.execute("""
        CREATE TABLE IF NOT EXISTS services (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            category TEXT NOT NULL,
            price INTEGER NOT NULL,
            duration_min INTEGER NOT NULL,
            description TEXT NOT NULL
        )
    """)

    cur.execute("""
        CREATE TABLE IF NOT EXISTS doctors (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            full_name TEXT NOT NULL,
            specialty TEXT NOT NULL,
            experience_years INTEGER NOT NULL,
            bio TEXT NOT NULL,
            work_days TEXT NOT NULL,
            start_hour INTEGER NOT NULL,
            end_hour INTEGER NOT NULL
        )
    """)

    cur.execute("""
        CREATE TABLE IF NOT EXISTS appointments (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            doctor_id INTEGER NOT NULL,
            service_id INTEGER NOT NULL,
            appointment_date TEXT NOT NULL,
            appointment_time TEXT NOT NULL,
            owner_name TEXT NOT NULL,
            phone TEXT NOT NULL,
            pet_name TEXT NOT NULL,
            pet_type TEXT NOT NULL,
            comment TEXT DEFAULT '',
            status TEXT NOT NULL DEFAULT 'новая',
            created_at TEXT NOT NULL,
            FOREIGN KEY (doctor_id) REFERENCES doctors(id),
            FOREIGN KEY (service_id) REFERENCES services(id)
        )
    """)

    # Тестовый пользователь для быстрого входа (логин: ivanova, пароль: 123456)
    cur.execute("SELECT COUNT(*) FROM users")
    if cur.fetchone()[0] == 0:
        cur.execute(
            "INSERT INTO users (login, password_hash, full_name, phone) VALUES (?, ?, ?, ?)",
            ("ivanova", hash_password("123456"), "Иванова Мария", "+79991112233"),
        )

    # Заполняем услуги, если таблица пустая
    cur.execute("SELECT COUNT(*) FROM services")
    if cur.fetchone()[0] == 0:
        services_data = [
            ("Первичный приём терапевта", "Терапия", 1200, 30, "Осмотр питомца, сбор анамнеза, постановка предварительного диагноза и план лечения."),
            ("Повторный приём терапевта", "Терапия", 800, 20, "Контроль состояния животного и корректировка назначений."),
            ("Комплексная вакцинация", "Вакцинация", 2200, 20, "Прививка импортной или отечественной вакциной с отметкой в ветпаспорте."),
            ("Чипирование питомца", "Вакцинация", 1500, 15, "Введение микрочипа и занесение данных в единую базу."),
            ("УЗИ брюшной полости", "Диагностика", 1900, 30, "Ультразвуковое исследование внутренних органов с расшифровкой."),
            ("Анализ крови (общий + биохимия)", "Диагностика", 1600, 15, "Забор крови и лабораторная диагностика основных показателей."),
            ("Стерилизация / кастрация", "Хирургия", 4500, 60, "Плановая операция под безопасным наркозом с наблюдением."),
            ("Обработка ран и снятие швов", "Хирургия", 950, 20, "Антисептическая обработка, перевязка или снятие послеоперационных швов."),
        ]
        cur.executemany(
            "INSERT INTO services (name, category, price, duration_min, description) VALUES (?, ?, ?, ?, ?)",
            services_data,
        )

    # Заполняем врачей, если таблица пустая
    # work_days: 0=Пн, 1=Вт, 2=Ср, 3=Чт, 4=Пт, 5=Сб, 6=Вс
    cur.execute("SELECT COUNT(*) FROM doctors")
    if cur.fetchone()[0] == 0:
        doctors_data = [
            (
                "Смирнова Елена Викторовна",
                "Ветеринарный терапевт",
                9,
                "Специализируется на лечении кошек и собак, ведении хронических заболеваний и профилактике.",
                "0,1,2,3,4",
                9,
                18,
            ),
            (
                "Ковалёв Андрей Сергеевич",
                "Хирург",
                11,
                "Проводит плановые и экстренные операции, травматологию и послеоперационное ведение.",
                "1,2,3,4,5",
                10,
                19,
            ),
            (
                "Морозова Ольга Дмитриевна",
                "Врач УЗИ и диагностики",
                6,
                "Выполняет УЗИ-диагностику, расшифровку анализов и предоперационное обследование.",
                "0,2,4,5",
                9,
                17,
            ),
            (
                "Волков Дмитрий Павлович",
                "Терапевт, вакцинация",
                5,
                "Проводит вакцинацию, чипирование, дерматологические осмотры и консультации по питанию.",
                "2,3,4,5,6",
                10,
                18,
            ),
        ]
        cur.executemany(
            """INSERT INTO doctors (full_name, specialty, experience_years, bio, work_days, start_hour, end_hour)
               VALUES (?, ?, ?, ?, ?, ?, ?)""",
            doctors_data,
        )

    # Пара тестовых записей, чтобы расписание и админка не были пустыми
    cur.execute("SELECT COUNT(*) FROM appointments")
    if cur.fetchone()[0] == 0:
        today_str = date.today().isoformat()
        tomorrow_str = (date.today() + timedelta(days=1)).isoformat()
        demo_appointments = [
            (1, 1, today_str, "10:00", "Иванова Мария", "+79991112233", "Барсик", "Кот", "Плохо ест второй день", "подтверждена", today_str),
            (2, 7, tomorrow_str, "12:00", "Петров Алексей", "+79994445566", "Рекс", "Собака", "Плановый осмотр перед операцией", "новая", today_str),
        ]
        cur.executemany(
            """INSERT INTO appointments
               (doctor_id, service_id, appointment_date, appointment_time, owner_name, phone, pet_name, pet_type, comment, status, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            demo_appointments,
        )

    conn.commit()
    conn.close()
