const DAY_NAMES = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];

const CATEGORY_ICONS = {
  "Терапия": "/static/images/cat-therapy.svg",
  "Вакцинация": "/static/images/cat-vaccine.svg",
  "Диагностика": "/static/images/cat-diag.svg",
  "Хирургия": "/static/images/cat-surgery.svg",
};

const DOCTOR_PHOTOS = {
  1: "/static/images/doc-1.jpg",
  2: "/static/images/doc-2.jpg",
  3: "/static/images/doc-3.svg",
  4: "/static/images/doc-4.svg",
};

function formatWorkDays(workDaysStr) {
  return workDaysStr
    .split(",")
    .map((d) => DAY_NAMES[Number(d.trim())])
    .filter(Boolean)
    .join(", ");
}

async function loadServices(category = "Все") {
  const url = category === "Все" ? "/api/services" : `/api/services?category=${encodeURIComponent(category)}`;
  const res = await fetch(url);
  const services = await res.json();

  const container = document.getElementById("services-list");
  container.innerHTML = "";

  services.forEach((s) => {
    const icon = CATEGORY_ICONS[s.category] || "/static/images/cat-therapy.svg";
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

  // Заполняем select услуг один раз, когда загружены все
  if (category === "Все") {
    const select = document.getElementById("service-select");
    select.innerHTML = services
      .map((s) => `<option value="${s.id}">${s.name} (${s.price} ₽)</option>`)
      .join("");
  }
}

async function loadDoctors() {
  const res = await fetch("/api/doctors");
  const doctors = await res.json();

  const container = document.getElementById("doctors-list");
  const select = document.getElementById("doctor-select");
  container.innerHTML = "";
  select.innerHTML = "";

  doctors.forEach((doc) => {
    const daysText = formatWorkDays(doc.work_days);
    const hoursText = `${String(doc.start_hour).padStart(2, "0")}:00 – ${String(doc.end_hour).padStart(2, "0")}:00`;
    const photo = DOCTOR_PHOTOS[doc.id] || "/static/images/doc-3.svg";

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

  const res = await fetch(`/api/slots?doctor_id=${doctorId}&appointment_date=${dateVal}`);
  const data = await res.json();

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

async function submitBooking(event) {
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

  const res = await fetch("/api/appointments", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json();

  if (!res.ok) {
    msgBox.innerHTML = `<div class="alert alert-error">${data.detail || "Ошибка при записи"}</div>`;
    return;
  }

  msgBox.innerHTML = `<div class="alert alert-success">Запись №${data.id} успешно создана на ${payload.appointment_date} в ${payload.appointment_time}!</div>`;
  document.getElementById("comment-input").value = "";
  await loadSlots();
}

async function searchMyAppointments() {
  const phone = document.getElementById("search-phone").value.trim();
  const resultBox = document.getElementById("my-appointments-result");

  if (phone.length < 5) {
    resultBox.innerHTML = '<div class="alert alert-error">Введите номер телефона.</div>';
    return;
  }

  const res = await fetch(`/api/appointments/by-phone?phone=${encodeURIComponent(phone)}`);
  const items = await res.json();

  if (items.length === 0) {
    resultBox.innerHTML = '<p class="muted">По этому номеру записей не найдено.</p>';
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
            <th>Питомец</th>
            <th>Статус</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
  `;

  items.forEach((a) => {
    const canCancel = a.status === "новая" || a.status === "подтверждена";
    html += `
      <tr>
        <td>${a.appointment_date} ${a.appointment_time}</td>
        <td>${a.doctor_name}</td>
        <td>${a.service_name} (${a.service_price} ₽)</td>
        <td>${a.pet_name} (${a.pet_type})</td>
        <td class="status-${a.status}">${a.status}</td>
        <td>
          ${canCancel ? `<button class="btn btn-danger cancel-btn" data-id="${a.id}">Отменить</button>` : ""}
        </td>
      </tr>
    `;
  });

  html += "</tbody></table></div>";
  resultBox.innerHTML = html;

  resultBox.querySelectorAll(".cancel-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      await fetch(`/api/appointments/${btn.dataset.id}/cancel?phone=${encodeURIComponent(phone)}`, {
        method: "POST",
      });
      await searchMyAppointments();
      await loadSlots();
    });
  });
}

document.addEventListener("DOMContentLoaded", () => {
  const dateInput = document.getElementById("date-input");
  const today = new Date().toISOString().split("T")[0];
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
  document.getElementById("booking-form").addEventListener("submit", submitBooking);
  document.getElementById("search-btn").addEventListener("click", searchMyAppointments);

  loadServices("Все");
  loadDoctors();
});
