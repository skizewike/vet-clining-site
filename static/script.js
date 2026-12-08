const DAY_NAMES = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];

const CATEGORY_ICONS = {
  "Терапия": "static/images/cat-therapy.svg",
  "Вакцинация": "static/images/cat-vaccine.svg",
  "Диагностика": "static/images/cat-diag.svg",
  "Хирургия": "static/images/cat-surgery.svg",
};

const DOCTOR_PHOTOS = {
  1: "static/images/doc-1.jpg",
  2: "static/images/doc-2.jpg",
  3: "static/images/doc-3.svg",
  4: "static/images/doc-4.svg",
};

function formatWorkDays(workDaysStr) {
  return workDaysStr
    .split(",")
    .map((d) => DAY_NAMES[Number(d.trim())])
    .filter(Boolean)
    .join(", ");
}

/* ===== Мобильное бургер-меню ===== */
function initMobileMenu() {
  const toggleBtn = document.getElementById("menu-toggle");
  const nav = document.getElementById("main-nav");
  if (!toggleBtn || !nav) return;

  toggleBtn.addEventListener("click", () => {
    const isOpen = nav.classList.toggle("open");
    toggleBtn.setAttribute("aria-expanded", String(isOpen));
    toggleBtn.textContent = isOpen ? "✕" : "☰";
  });

  nav.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", () => {
      nav.classList.remove("open");
      toggleBtn.setAttribute("aria-expanded", "false");
      toggleBtn.textContent = "☰";
    });
  });
}

/* ===== Авторизация и регистрация ===== */
function renderAuthState() {
  const user = VetApi.getCurrentUser();
  const controls = document.getElementById("auth-controls");
  const ownerInput = document.getElementById("owner-name");
  const phoneInput = document.getElementById("phone-input");
  const searchPhone = document.getElementById("search-phone");
  const hint = document.getElementById("my-appointments-hint");

  if (user) {
    controls.innerHTML = `
      <span class="user-pill">${user.full_name}</span>
      <button type="button" class="btn btn-outline" id="logout-btn">Выйти</button>
    `;
    document.getElementById("logout-btn").addEventListener("click", () => {
      VetApi.setCurrentUser(null);
      renderAuthState();
      loadMyAppointmentsList();
    });

    if (!ownerInput.value) ownerInput.value = user.full_name;
    if (!phoneInput.value) phoneInput.value = user.phone;
    searchPhone.value = user.phone;
    hint.textContent = `Вы вошли как ${user.full_name} (${user.login}). Показаны ваши записи:`;
  } else {
    controls.innerHTML = `<button type="button" class="btn btn-outline" id="open-auth-btn">Войти</button>`;
    document.getElementById("open-auth-btn").addEventListener("click", openAuthModal);
    hint.textContent = "Ниже показаны последние записи клиники. Войдите в личный кабинет или введите свой телефон для фильтрации.";
  }
}

function openAuthModal() {
  document.getElementById("auth-message").innerHTML = "";
  document.getElementById("auth-modal").classList.add("open");
}

function closeAuthModal() {
  document.getElementById("auth-modal").classList.remove("open");
}

function initAuthModal() {
  const modal = document.getElementById("auth-modal");
  const tabLogin = document.getElementById("tab-login");
  const tabReg = document.getElementById("tab-register");
  const loginForm = document.getElementById("login-form");
  const regForm = document.getElementById("register-form");
  const msgBox = document.getElementById("auth-message");

  document.getElementById("close-auth-btn").addEventListener("click", closeAuthModal);
  modal.addEventListener("click", (e) => {
    if (e.target === modal) closeAuthModal();
  });

  tabLogin.addEventListener("click", () => {
    tabLogin.classList.add("active");
    tabReg.classList.remove("active");
    loginForm.style.display = "block";
    regForm.style.display = "none";
    msgBox.innerHTML = "";
  });

  tabReg.addEventListener("click", () => {
    tabReg.classList.add("active");
    tabLogin.classList.remove("active");
    regForm.style.display = "block";
    loginForm.style.display = "none";
    msgBox.innerHTML = "";
  });

  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const res = await VetApi.login({
      login: document.getElementById("login-username").value,
      password: document.getElementById("login-password").value,
    });
    if (!res.ok) {
      msgBox.innerHTML = `<div class="alert alert-error">${res.data.detail || "Ошибка входа"}</div>`;
      return;
    }
    closeAuthModal();
    renderAuthState();
    await loadMyAppointmentsList();
  });

  regForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const res = await VetApi.register({
      login: document.getElementById("reg-username").value,
      full_name: document.getElementById("reg-name").value,
      phone: document.getElementById("reg-phone").value,
      password: document.getElementById("reg-password").value,
    });
    if (!res.ok) {
      msgBox.innerHTML = `<div class="alert alert-error">${res.data.detail || "Ошибка регистрации"}</div>`;
      return;
    }
    closeAuthModal();
    renderAuthState();
    await loadMyAppointmentsList();
  });
}

/* ===== Услуги и врачи ===== */
async function loadServices(category = "Все") {
  const services = await VetApi.getServices(category);

  const container = document.getElementById("services-list");
  container.innerHTML = "";

  services.forEach((s) => {
    const icon = CATEGORY_ICONS[s.category] || "static/images/cat-therapy.svg";
    const card = document.createElement("div");
    card.className = "card";
    card.innerHTML = `
      <div class="service-head">
        <img src="${icon}" alt="${s.category}" class="service-icon">
        <div>
          <span class="badge">${s.category}</span>
          <h3>${s.name}</h3>
        </div>
      </div>
      <p class="muted">${s.description}</p>
      <div class="price-row">
        <span class="muted">Длительность: ${s.duration_min} мин</span>
        <span class="price">${s.price} ₽</span>
      </div>
    `;
    container.appendChild(card);
  });

  if (category === "Все") {
    const select = document.getElementById("service-select");
    select.innerHTML = services
      .map((s) => `<option value="${s.id}">${s.name} (${s.price} ₽)</option>`)
      .join("");
  }
}

async function loadDoctors() {
  const doctors = await VetApi.getDoctors();

  const container = document.getElementById("doctors-list");
  const select = document.getElementById("doctor-select");
  container.innerHTML = "";
  select.innerHTML = "";

  doctors.forEach((doc) => {
    const daysText = formatWorkDays(doc.work_days);
    const hoursText = `${String(doc.start_hour).padStart(2, "0")}:00 – ${String(doc.end_hour).padStart(2, "0")}:00`;
    const photo = DOCTOR_PHOTOS[doc.id] || "static/images/doc-3.svg";

    const card = document.createElement("div");
    card.className = "card";
    card.innerHTML = `
      <div class="doctor-head">
        <img src="${photo}" alt="${doc.full_name}" class="doctor-photo">
        <div>
          <span class="badge">${doc.specialty}</span>
          <h3>${doc.full_name}</h3>
          <p class="muted">Стаж: ${doc.experience_years} лет</p>
        </div>
      </div>
      <p class="muted" style="margin-bottom: 12px;">${doc.bio}</p>
      <div class="price-row">
        <span class="muted"><strong>График:</strong> ${daysText}, ${hoursText}</span>
        <button type="button" class="btn btn-outline choose-doc-btn" data-id="${doc.id}">Записаться</button>
      </div>
    `;
    container.appendChild(card);

    const opt = document.createElement("option");
    opt.value = doc.id;
    opt.textContent = `${doc.full_name} (${doc.specialty})`;
    select.appendChild(opt);
  });

  document.querySelectorAll(".choose-doc-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      select.value = btn.dataset.id;
      loadSlots();
      document.getElementById("booking").scrollIntoView({ behavior: "smooth" });
    });
  });

  await loadSlots();
}

async function loadSlots() {
  const doctorId = document.getElementById("doctor-select").value;
  const dateVal = document.getElementById("date-input").value;
  const container = document.getElementById("slots-container");
  const hiddenTime = document.getElementById("selected-time");

  hiddenTime.value = "";
  if (!doctorId || !dateVal) {
    container.innerHTML = '<span class="muted">Выберите врача и дату</span>';
    return;
  }

  const data = await VetApi.getSlots(doctorId, dateVal);

  if (!data.working) {
    container.innerHTML = '<span class="muted">В этот день врач не принимает. Выберите другую дату.</span>';
    return;
  }

  container.innerHTML = "";
  data.slots.forEach((slot) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "slot-btn";
    btn.textContent = slot.time;
    btn.disabled = !slot.available;

    btn.addEventListener("click", () => {
      document.querySelectorAll(".slot-btn").forEach((b) => b.classList.remove("selected"));
      btn.classList.add("selected");
      hiddenTime.value = slot.time;
    });
    container.appendChild(btn);
  });
}

async function submitBookingForm(event) {
  event.preventDefault();
  const msgBox = document.getElementById("booking-message");
  const timeVal = document.getElementById("selected-time").value;

  if (!timeVal) {
    msgBox.innerHTML = '<div class="alert alert-error">Пожалуйста, выберите свободное время приёма.</div>';
    return;
  }

  const payload = {
    doctor_id: Number(document.getElementById("doctor-select").value),
    service_id: Number(document.getElementById("service-select").value),
    appointment_date: document.getElementById("date-input").value,
    appointment_time: timeVal,
    owner_name: document.getElementById("owner-name").value,
    phone: document.getElementById("phone-input").value,
    pet_name: document.getElementById("pet-name").value,
    pet_type: document.getElementById("pet-type").value,
    comment: document.getElementById("comment-input").value,
  };

  let res;
  try {
    // Основной способ отправки заявки
    res = await VetApi.createAppointment(payload);
  } catch (err) {
    // Запасной вариант отправки при сбое сети
    console.warn("Основная отправка не удалась, использую резервное сохранение:", err);
    res = VetApi.saveAppointmentLocallyFallback(payload);
  }

  if (res && res.ok) {
    msgBox.innerHTML = `<div class="alert alert-success">Запись №${res.data.id} успешно создана на ${payload.appointment_date} в ${payload.appointment_time}!</div>`;
    document.getElementById("comment-input").value = "";
    await loadSlots();
    await loadMyAppointmentsList();
  } else if (res && res.data && res.data.detail) {
    msgBox.innerHTML = `<div class="alert alert-error">${res.data.detail}</div>`;
  } else {
    msgBox.innerHTML = '<div class="alert alert-error">Не удалось отправить заявку. Попробуйте ещё раз.</div>';
  }
}

function normalizePhoneClient(phone) {
  let digits = String(phone || "").replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("8")) {
    digits = "7" + digits.slice(1);
  }
  return digits;
}

/* ===== Раздел «Мои записи» ===== */
function renderAppointmentsTable(items) {
  const resultBox = document.getElementById("my-appointments-result");
  const currentUser = VetApi.getCurrentUser();
  const userPhone = currentUser ? normalizePhoneClient(currentUser.phone) : "";

  if (!items || items.length === 0) {
    resultBox.innerHTML = '<p class="muted">Записей пока нет. Вы можете оформить новую запись в форме выше.</p>';
    return;
  }

  let html = `
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Дата и время</th>
            <th>Врач</th>
            <th>Услуга</th>
            <th>Владелец и питомец</th>
            <th>Статус</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
  `;

  items.forEach((a) => {
    const isOwner = Boolean(currentUser && normalizePhoneClient(a.phone) === userPhone);
    const isActive = a.status === "новая" || a.status === "подтверждена";
    const canCancel = isOwner && isActive;
    html += `
      <tr>
        <td>${a.appointment_date} ${a.appointment_time}</td>
        <td>${a.doctor_name}</td>
        <td>${a.service_name} (${a.service_price} ₽)</td>
        <td>${a.owner_name} — ${a.pet_name} (${a.pet_type})</td>
        <td class="status-${a.status}">${a.status}</td>
        <td>
          ${canCancel ? `<button class="btn btn-danger cancel-btn" data-id="${a.id}" data-phone="${a.phone}">Отменить</button>` : ""}
        </td>
      </tr>
    `;
  });

  html += "</tbody></table></div>";
  resultBox.innerHTML = html;

  resultBox.querySelectorAll(".cancel-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      await VetApi.cancelAppointment(btn.dataset.id, btn.dataset.phone);
      await loadMyAppointmentsList();
      await loadSlots();
    });
  });
}

async function loadMyAppointmentsList() {
  const user = VetApi.getCurrentUser();
  const phoneField = document.getElementById("search-phone").value.trim();

  if (phoneField.length >= 5) {
    const items = await VetApi.findAppointmentsByPhone(phoneField);
    renderAppointmentsTable(items);
    return;
  }

  if (user) {
    const items = await VetApi.findAppointmentsByPhone(user.phone);
    renderAppointmentsTable(items);
    return;
  }

  const recent = await VetApi.getRecentAppointments();
  renderAppointmentsTable(recent);
}

async function searchMyAppointments() {
  const phone = document.getElementById("search-phone").value.trim();
  const resultBox = document.getElementById("my-appointments-result");

  if (phone.length < 5) {
    resultBox.innerHTML = '<div class="alert alert-error">Введите номер телефона для поиска.</div>';
    return;
  }

  const items = await VetApi.findAppointmentsByPhone(phone);
  renderAppointmentsTable(items);
}

document.addEventListener("DOMContentLoaded", () => {
  initMobileMenu();
  initAuthModal();
  renderAuthState();

  const dateInput = document.getElementById("date-input");
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  dateInput.min = today;
  dateInput.value = today;

  document.querySelectorAll(".filter-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".filter-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      loadServices(btn.dataset.category);
    });
  });

  document.getElementById("doctor-select").addEventListener("change", loadSlots);
  document.getElementById("date-input").addEventListener("change", loadSlots);
  document.getElementById("booking-form").addEventListener("submit", submitBookingForm);
  document.getElementById("search-btn").addEventListener("click", searchMyAppointments);
  document.getElementById("reset-search-btn").addEventListener("click", async () => {
    document.getElementById("search-phone").value = "";
    const recent = await VetApi.getRecentAppointments();
    renderAppointmentsTable(recent);
  });

  loadServices("Все");
  loadDoctors();
  loadMyAppointmentsList();
});
