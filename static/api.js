(function () {
  const STORAGE_KEY = "vet_clinic_data_v2";
  const USER_KEY = "vet_clinic_current_user";
  const ADMIN_PASS = "admin123";
  const LOGIN_REGEX = /^[a-zA-Z0-9_.-]{3,32}$/;
  const SQL_INJECTION_REGEX = /(--|;|\/\*|\*\/|\b(union|select|drop|delete|insert|update|alter|exec)\b)/i;

  function hasUnsafeSqlInput(value) {
    return Boolean(value && SQL_INJECTION_REGEX.test(String(value)));
  }

  let useStaticMode =
    window.location.hostname.endsWith("github.io") ||
    window.location.protocol === "file:";

  function todayPlus(days) {
    const d = new Date();
    d.setDate(d.getDate() + days);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}`;
  }

  function createSeedData() {
    const todayStr = todayPlus(0);
    const tomorrowStr = todayPlus(1);
    return {
      users: [
        { id: 1, login: "ivanova", password: "123456", full_name: "Иванова Мария", phone: "+79991112233" },
      ],
      services: [
        { id: 1, name: "Первичный приём терапевта", category: "Терапия", price: 1200, duration_min: 30, description: "Осмотр питомца, сбор анамнеза, постановка предварительного диагноза и план лечения." },
        { id: 2, name: "Повторный приём терапевта", category: "Терапия", price: 800, duration_min: 20, description: "Контроль состояния животного и корректировка назначений." },
        { id: 3, name: "Комплексная вакцинация", category: "Вакцинация", price: 2200, duration_min: 20, description: "Прививка импортной или отечественной вакциной с отметкой в ветпаспорте." },
        { id: 4, name: "Чипирование питомца", category: "Вакцинация", price: 1500, duration_min: 15, description: "Введение микрочипа и занесение данных в единую базу." },
        { id: 5, name: "УЗИ брюшной полости", category: "Диагностика", price: 1900, duration_min: 30, description: "Ультразвуковое исследование внутренних органов с расшифровкой." },
        { id: 6, name: "Анализ крови (общий + биохимия)", category: "Диагностика", price: 1600, duration_min: 15, description: "Забор крови и лабораторная диагностика основных показателей." },
        { id: 7, name: "Стерилизация / кастрация", category: "Хирургия", price: 4500, duration_min: 60, description: "Плановая операция под безопасным наркозом с наблюдением." },
        { id: 8, name: "Обработка ран и снятие швов", category: "Хирургия", price: 950, duration_min: 20, description: "Антисептическая обработка, перевязка или снятие послеоперационных швов." },
      ],
      doctors: [
        { id: 1, full_name: "Смирнова Елена Викторовна", specialty: "Ветеринарный терапевт", experience_years: 9, bio: "Специализируется на лечении кошек и собак, ведении хронических заболеваний и профилактике.", work_days: "0,1,2,3,4", start_hour: 9, end_hour: 18 },
        { id: 2, full_name: "Ковалёв Андрей Сергеевич", specialty: "Хирург", experience_years: 11, bio: "Проводит плановые и экстренные операции, травматологию и послеоперационное ведение.", work_days: "1,2,3,4,5", start_hour: 10, end_hour: 19 },
        { id: 3, full_name: "Морозова Ольга Дмитриевна", specialty: "Врач УЗИ и диагностики", experience_years: 6, bio: "Выполняет УЗИ-диагностику, расшифровку анализов и предоперационное обследование.", work_days: "0,2,4,5", start_hour: 9, end_hour: 17 },
        { id: 4, full_name: "Волков Дмитрий Павлович", specialty: "Терапевт, вакцинация", experience_years: 5, bio: "Проводит вакцинацию, чипирование, дерматологические осмотры и консультации по питанию.", work_days: "2,3,4,5,6", start_hour: 10, end_hour: 18 },
      ],
      appointments: [
        { id: 1, doctor_id: 1, service_id: 1, appointment_date: todayStr, appointment_time: "10:00", owner_name: "Иванова Мария", phone: "+79991112233", pet_name: "Барсик", pet_type: "Кот", comment: "Плохо ест второй день", status: "подтверждена", created_at: todayStr },
        { id: 2, doctor_id: 2, service_id: 7, appointment_date: tomorrowStr, appointment_time: "12:00", owner_name: "Петров Алексей", phone: "+79994445566", pet_name: "Рекс", pet_type: "Собака", comment: "Плановый осмотр перед операцией", status: "новая", created_at: todayStr },
      ],
    };
  }

  function loadDb() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (!parsed.users) parsed.users = createSeedData().users;
        return parsed;
      }
    } catch (e) {
      // ignore storage errors
    }
    const seed = createSeedData();
    saveDb(seed);
    return seed;
  }

  function saveDb(db) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    } catch (e) {
      // ignore storage errors
    }
  }

  function normalizePhone(phone) {
    let digits = String(phone || "").replace(/\D/g, "");
    if (digits.length === 11 && digits.startsWith("8")) {
      digits = "7" + digits.slice(1);
    }
    return digits;
  }

  async function requestServer(url, options) {
    if (useStaticMode) {
      return null;
    }
    try {
      const res = await fetch(url, options);
      const contentType = res.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) {
        useStaticMode = true;
        return null;
      }
      const data = await res.json();
      return { ok: res.ok, status: res.status, data };
    } catch (err) {
      useStaticMode = true;
      return null;
    }
  }

  function joinAppointments(db, list) {
    return list
      .map((a) => {
        const doc = db.doctors.find((d) => d.id === a.doctor_id);
        const srv = db.services.find((s) => s.id === a.service_id);
        return {
          ...a,
          doctor_name: doc ? doc.full_name : "Врач",
          service_name: srv ? srv.name : "Услуга",
          service_price: srv ? srv.price : 0,
        };
      })
      .sort((a, b) => {
        const keyA = `${a.appointment_date} ${a.appointment_time}`;
        const keyB = `${b.appointment_date} ${b.appointment_time}`;
        return keyB.localeCompare(keyA);
      });
  }

  window.VetApi = {
    getCurrentUser() {
      try {
        const raw = localStorage.getItem(USER_KEY);
        return raw ? JSON.parse(raw) : null;
      } catch (e) {
        return null;
      }
    },

    setCurrentUser(user) {
      try {
        if (user) {
          localStorage.setItem(USER_KEY, JSON.stringify(user));
        } else {
          localStorage.removeItem(USER_KEY);
        }
      } catch (e) {
        // ignore
      }
    },

    async register(payload) {
      const srv = await requestServer("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (srv) {
        if (srv.ok && srv.data.user) this.setCurrentUser(srv.data.user);
        return srv;
      }

      const login = (payload.login || "").trim().toLowerCase();
      if (hasUnsafeSqlInput(login) || hasUnsafeSqlInput(payload.full_name) || hasUnsafeSqlInput(payload.phone)) {
        return { ok: false, data: { detail: "Поля содержат недопустимые символы" } };
      }
      if (!LOGIN_REGEX.test(login)) {
        return { ok: false, data: { detail: "Логин: 3–32 символа (латиница, цифры, ., -, _)" } };
      }
      if ((payload.password || "").length < 4 || !payload.full_name.trim() || !payload.phone.trim()) {
        return { ok: false, data: { detail: "Пароль от 4 символов, заполните имя и телефон" } };
      }

      const db = loadDb();
      if (db.users.some((u) => u.login === login)) {
        return { ok: false, data: { detail: "Пользователь с таким логином уже существует" } };
      }

      const newUser = {
        id: db.users.reduce((m, u) => Math.max(m, u.id), 0) + 1,
        login,
        password: payload.password,
        full_name: payload.full_name.trim(),
        phone: payload.phone.trim(),
      };
      db.users.push(newUser);
      saveDb(db);

      const safeUser = { id: newUser.id, login: newUser.login, full_name: newUser.full_name, phone: newUser.phone };
      this.setCurrentUser(safeUser);
      return { ok: true, data: { user: safeUser } };
    },

    async login(payload) {
      const srv = await requestServer("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (srv) {
        if (srv.ok && srv.data.user) this.setCurrentUser(srv.data.user);
        return srv;
      }

      const login = (payload.login || "").trim().toLowerCase();
      const db = loadDb();
      const user = db.users.find((u) => u.login === login && u.password === payload.password);
      if (!user) {
        return { ok: false, data: { detail: "Неверный логин или пароль" } };
      }

      const safeUser = { id: user.id, login: user.login, full_name: user.full_name, phone: user.phone };
      this.setCurrentUser(safeUser);
      return { ok: true, data: { user: safeUser } };
    },

    async getServices(category = "Все") {
      const url = category === "Все" ? "/api/services" : `/api/services?category=${encodeURIComponent(category)}`;
      const srv = await requestServer(url);
      if (srv) return srv.data;

      const db = loadDb();
      if (category && category !== "Все") {
        return db.services.filter((s) => s.category === category);
      }
      return db.services;
    },

    async getDoctors() {
      const srv = await requestServer("/api/doctors");
      if (srv) return srv.data;
      return loadDb().doctors;
    },

    async getSlots(doctorId, appointmentDate) {
      const srv = await requestServer(`/api/slots?doctor_id=${doctorId}&appointment_date=${encodeURIComponent(appointmentDate)}`);
      if (srv) return srv.data;

      const db = loadDb();
      const doc = db.doctors.find((d) => d.id === Number(doctorId));
      if (!doc) return { working: false, slots: [] };

      const dt = new Date(`${appointmentDate}T00:00:00`);
      const pyWeekday = (dt.getDay() + 6) % 7;
      const workDays = doc.work_days.split(",").map((x) => Number(x.trim()));

      if (!workDays.includes(pyWeekday)) {
        return { working: false, slots: [] };
      }

      const booked = new Set(
        db.appointments
          .filter((a) => a.doctor_id === doc.id && a.appointment_date === appointmentDate && a.status !== "отменена")
          .map((a) => a.appointment_time)
      );

      const slots = [];
      for (let h = doc.start_hour; h < doc.end_hour; h++) {
        for (const m of ["00", "30"]) {
          const t = `${String(h).padStart(2, "0")}:${m}`;
          slots.push({ time: t, available: !booked.has(t) });
        }
      }
      return { working: true, slots };
    },

    saveAppointmentLocallyFallback(payload) {
      if (!payload.owner_name.trim() || !payload.phone.trim() || !payload.pet_name.trim()) {
        return { ok: false, data: { detail: "Заполните имя, телефон и кличку питомца" } };
      }
      if (hasUnsafeSqlInput(payload.owner_name) || hasUnsafeSqlInput(payload.pet_name) || hasUnsafeSqlInput(payload.comment)) {
        return { ok: false, data: { detail: "Поля содержат недопустимые символы" } };
      }

      const db = loadDb();
      const exists = db.appointments.some(
        (a) =>
          a.doctor_id === payload.doctor_id &&
          a.appointment_date === payload.appointment_date &&
          a.appointment_time === payload.appointment_time &&
          a.status !== "отменена"
      );
      if (exists) {
        return { ok: false, data: { detail: "Это время уже занято, выберите другое" } };
      }

      const nextId = db.appointments.reduce((max, item) => Math.max(max, item.id), 0) + 1;
      const now = new Date();
      const createdAt = `${todayPlus(0)} ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;

      db.appointments.push({
        id: nextId,
        doctor_id: payload.doctor_id,
        service_id: payload.service_id,
        appointment_date: payload.appointment_date,
        appointment_time: payload.appointment_time,
        owner_name: payload.owner_name.trim(),
        phone: payload.phone.trim(),
        pet_name: payload.pet_name.trim(),
        pet_type: payload.pet_type.trim(),
        comment: (payload.comment || "").trim(),
        status: "новая",
        created_at: createdAt,
      });
      saveDb(db);
      return { ok: true, fallback: true, data: { id: nextId, message: "Запись успешно создана" } };
    },

    async createAppointment(payload) {
      const srv = await requestServer("/api/appointments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (srv) return srv;

      // Запасной путь сохранения, если сервер недоступен
      return this.saveAppointmentLocallyFallback(payload);
    },

    async getRecentAppointments() {
      const srv = await requestServer("/api/appointments/recent");
      if (srv) return srv.data;

      const db = loadDb();
      return joinAppointments(db, db.appointments).slice(0, 10);
    },

    async findAppointmentsByPhone(phone) {
      const srv = await requestServer(`/api/appointments/by-phone?phone=${encodeURIComponent(phone)}`);
      if (srv) return srv.data;

      const db = loadDb();
      const target = normalizePhone(phone);
      const matched = db.appointments.filter((a) => normalizePhone(a.phone) === target);
      return joinAppointments(db, matched);
    },

    async cancelAppointment(id, phone) {
      const srv = await requestServer(`/api/appointments/${id}/cancel?phone=${encodeURIComponent(phone)}`, {
        method: "POST",
      });
      if (srv) return srv;

      const db = loadDb();
      const target = normalizePhone(phone);
      const item = db.appointments.find((a) => a.id === Number(id) && normalizePhone(a.phone) === target);
      if (!item) return { ok: false, data: { detail: "Запись не найдена" } };

      item.status = "отменена";
      saveDb(db);
      return { ok: true, data: { message: "Запись отменена" } };
    },

    async adminGetAppointments(password) {
      const srv = await requestServer(`/api/admin/appointments?password=${encodeURIComponent(password)}`);
      if (srv) return srv;

      if (password !== ADMIN_PASS) {
        return { ok: false, data: { detail: "Неверный пароль администратора" } };
      }
      const db = loadDb();
      return { ok: true, data: joinAppointments(db, db.appointments) };
    },

    async adminUpdateStatus(id, status, password) {
      const srv = await requestServer(`/api/admin/appointments/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status, password }),
      });
      if (srv) return srv;

      if (password !== ADMIN_PASS) return { ok: false };
      const db = loadDb();
      const item = db.appointments.find((a) => a.id === Number(id));
      if (item) {
        item.status = status;
        saveDb(db);
      }
      return { ok: true, data: { message: "Статус обновлён" } };
    },

    async adminUpdateSchedule(doctorId, workDays, startHour, endHour, password) {
      const srv = await requestServer(`/api/admin/doctors/${doctorId}/schedule`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ work_days: workDays, start_hour: startHour, end_hour: endHour, password }),
      });
      if (srv) return srv;

      if (password !== ADMIN_PASS || !(startHour >= 6 && startHour < endHour && endHour <= 22)) {
        return { ok: false };
      }
      const db = loadDb();
      const doc = db.doctors.find((d) => d.id === Number(doctorId));
      if (!doc) return { ok: false };

      doc.work_days = workDays;
      doc.start_hour = startHour;
      doc.end_hour = endHour;
      saveDb(db);
      return { ok: true, data: { message: "Расписание обновлено" } };
    },
  };
})();
