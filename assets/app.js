// Gza - прототип приложения каршеринга. Всё хранится в браузере (localStorage).

const STORE_KEY = "gza-state-v1";
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const money = (v) => v.toFixed(2).replace(".", ",") + " ₾";
const uid = () => Math.random().toString(36).slice(2, 8).toUpperCase();

// ---------- состояние ----------
function defaultState() {
  return {
    user: { name: "Катя", phone: "+995 555 12 34 56", email: "kate@example.com", birth: "2002-11-24" },
    license: { number: "GE 0482731", issued: "2021-06-10", expires: "2031-06-10", status: "Проверено" },
    settings: { notif: { push: true, sms: false, email: true }, city: "Тбилиси" },
    cards: [{ id: "c1", mask: "4242", brand: "Visa", exp: "12/29", main: true }],
    bookings: [],
    payments: [],
    carStatus: {},
    filters: { cls: [], gear: "any", seats: "any", fuel: [], minFuel: 0 },
    clock: { v: Date.now(), r: Date.now(), speed: 1 },
  };
}
let S;
try { S = JSON.parse(localStorage.getItem(STORE_KEY)) || defaultState(); } catch { S = defaultState(); }
function save() { try { localStorage.setItem(STORE_KEY, JSON.stringify(S)); } catch { /* приватный режим - живём в памяти */ } }

// Часы с ускорением для демонстрации
const now = () => S.clock.v + (Date.now() - S.clock.r) * S.clock.speed;
function setSpeed(x) { S.clock = { v: now(), r: Date.now(), speed: x }; save(); }

// ---------- справочники ----------
const carById = (id) => CARS.find((c) => c.id === id);
const modelOf = (car) => MODELS[car.model];
const tariffOf = (car) => TARIFFS[modelOf(car).cls];
const carStatus = (car) => S.carStatus[car.id] || "free";
const active = () => S.bookings.find((b) => ["waiting", "paused", "trip"].includes(b.status));
const unpaid = () => S.bookings.find((b) => b.payment && b.payment.status !== "Успешно" && b.total > 0);
const mainCard = () => S.cards.find((c) => c.main) || S.cards[0];

function distance(a, b) {
  const R = 6371000, toR = Math.PI / 180;
  const dLat = (b.lat - a.lat) * toR, dLng = (b.lng - a.lng) * toR;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * toR) * Math.cos(b.lat * toR) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
const walk = (m) => (m < 1000 ? Math.round(m / 10) * 10 + " м" : (m / 1000).toFixed(1).replace(".", ",") + " км") + " · " + Math.max(1, Math.round(m / 80)) + " мин пешком";

// ---------- расчёт стоимости брони ----------
function segMs(b, type) {
  return b.segments.filter((s) => s.t === type).reduce((sum, s) => sum + ((s.e ?? now()) - s.s), 0);
}
function cost(b) {
  const t = b.tariff, min = 60000;
  const wait = segMs(b, "wait"), pause = segMs(b, "pause"), trip = segMs(b, "trip");
  const paidWait = Math.max(0, wait - t.freeWait * min);
  const parts = {
    wait: (paidWait / min) * t.pause,
    pause: (pause / min) * t.pause,
    trip: (trip / min) * t.drive,
  };
  return { wait, pause, trip, paidWait, parts, total: Math.round((parts.wait + parts.pause + parts.trip) * 100) / 100 };
}
const fmtDur = (ms) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(sec).padStart(2, "0");
};
const fmtMin = (ms) => Math.round(ms / 60000) + " мин";

// ---------- фильтры ----------
function passes(car) {
  const f = S.filters, m = modelOf(car);
  if (f.cls.length && !f.cls.includes(m.cls)) return false;
  if (f.gear !== "any" && m.gear !== f.gear) return false;
  if (f.seats === "7" && m.seats < 7) return false;
  if (f.fuel.length && !f.fuel.includes(m.fuel)) return false;
  if (car.fuel < f.minFuel) return false;
  return true;
}
const filterCount = () => S.filters.cls.length + S.filters.fuel.length + (S.filters.gear !== "any") + (S.filters.seats !== "any") + (S.filters.minFuel > 0);
const visibleCars = () => CARS.filter((c) => carStatus(c) === "free" && passes(c))
  .sort((a, b) => distance(ME, a) - distance(ME, b));

// ---------- карта ----------
let map, markers = {};
function initMap() {
  map = L.map("map", { zoomControl: false, attributionControl: true }).setView([ME.lat, ME.lng], 14);
  L.tileLayer("https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png", {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/">CARTO</a>',
    maxZoom: 19,
  }).addTo(map);
  L.marker([ME.lat, ME.lng], { icon: L.divIcon({ className: "me", html: "<span></span>", iconSize: [18, 18] }), interactive: false }).addTo(map);
}
function renderMarkers() {
  Object.values(markers).forEach((m) => m.remove());
  markers = {};
  const b = active();
  CARS.forEach((car) => {
    const mine = b && b.carId === car.id;
    if (!mine && !(carStatus(car) === "free" && passes(car))) return;
    const t = tariffOf(car);
    const html = `<span class="pin pin-${modelOf(car).cls}${mine ? " pin-mine" : ""}">${mine ? "Ваша" : t.drive.toFixed(2).replace(".", ",") + " ₾"}</span>`;
    const mk = L.marker([car.lat, car.lng], { icon: L.divIcon({ className: "pin-wrap", html, iconSize: null }), keyboard: true, title: modelOf(car).brand + " " + modelOf(car).name })
      .addTo(map).on("click", () => (mine ? null : openCar(car.id)));
    markers[car.id] = mk;
  });
}

// ---------- список ----------
let listMode = false;
function renderList() {
  const cars = visibleCars();
  $("#list").innerHTML = cars.length
    ? cars.map((car) => {
        const m = modelOf(car), t = tariffOf(car);
        return `<button class="row" data-car="${car.id}" type="button">
          ${carIcon(m.cls)}
          <span class="row-main"><b>${esc(m.brand)} ${esc(m.name)}</b><small>${walk(distance(ME, car))}</small></span>
          <span class="row-side"><b>${money(t.drive)}</b><small>мин · ${car.fuel}%</small></span>
        </button>`;
      }).join("")
    : `<div class="empty"><p>Под эти фильтры машин нет.</p><button class="btn ghost" id="reset-filters" type="button">Сбросить фильтры</button></div>`;
}
function carIcon(cls) {
  return `<svg class="car-ico car-${cls}" viewBox="0 0 48 24" aria-hidden="true"><path d="M4 17v-4l5-6h20l8 6h5l2 4v1H4Z"/><circle cx="13" cy="18" r="3.5"/><circle cx="36" cy="18" r="3.5"/></svg>`;
}

// ---------- шторка ----------
function openSheet(html, onMount) {
  const sh = $("#sheet");
  clearTimeout(closeSheet.t);
  sh.innerHTML = `<div class="grab"></div>` + html;
  sh.hidden = false; $("#backdrop").hidden = false;
  requestAnimationFrame(() => sh.classList.add("open"));
  onMount && onMount(sh);
  const first = sh.querySelector("button, input, select");
  first && first.focus({ preventScroll: true });
}
function closeSheet() {
  const sh = $("#sheet");
  sh.classList.remove("open");
  $("#backdrop").hidden = true;
  closeSheet.t = setTimeout(() => (sh.hidden = true), 200);
}
function toast(text) {
  const t = $("#toast");
  t.textContent = text; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 2600);
}

// ---------- карточка машины ----------
function openCar(id) {
  const car = carById(id), m = modelOf(car), t = tariffOf(car);
  const busy = active();
  const debt = unpaid();
  let action;
  if (busy) action = `<p class="note">У вас уже есть активная бронь. Завершите её, чтобы взять другую машину.</p>`;
  else if (debt) action = `<button class="btn" id="go-pay" type="button">Оплатить прошлую поездку</button><p class="note">Новую бронь можно оформить после оплаты.</p>`;
  else if (!S.cards.length) action = `<button class="btn" id="go-cards" type="button">Привязать карту</button><p class="note">Для брони нужна банковская карта.</p>`;
  else action = `<button class="btn" id="do-book" type="button">Забронировать</button><p class="note">${t.freeWait} минут ожидания бесплатно, дальше ${money(t.pause)} за минуту.</p>`;

  openSheet(`
    <div class="car-head">
      ${carIcon(m.cls)}
      <div><h2>${esc(m.brand)} ${esc(m.name)}</h2><p class="muted">${esc(car.color)} · ${car.plate}</p></div>
      <span class="cls cls-${m.cls}">${t.name}</span>
    </div>
    <p class="muted">${walk(distance(ME, car))}</p>
    <dl class="specs">
      <div><dt>Топливо</dt><dd>${car.fuel}%</dd></div>
      <div><dt>Коробка</dt><dd>${GEAR[m.gear]}</dd></div>
      <div><dt>Мест</dt><dd>${m.seats}</dd></div>
      <div><dt>Двигатель</dt><dd>${FUEL[m.fuel]}</dd></div>
    </dl>
    <div class="prices">
      <div><b>${money(t.drive)}</b><span>минута в пути</span></div>
      <div><b>${money(t.pause)}</b><span>минута паузы</span></div>
    </div>
    ${action}
  `, (sh) => {
    sh.querySelector("#do-book")?.addEventListener("click", () => book(car.id));
    sh.querySelector("#go-cards")?.addEventListener("click", () => { closeSheet(); switchTab("profile"); setTimeout(addCard, 250); });
    sh.querySelector("#go-pay")?.addEventListener("click", () => openPay(debt.id));
  });
  map.panTo([car.lat - 0.004, car.lng], { animate: true });
}

// ---------- бронирование ----------
function book(carId) {
  const car = carById(carId);
  const t = tariffOf(car);
  const b = {
    id: uid(), carId, created: now(), status: "waiting",
    tariff: { ...t },
    segments: [{ t: "wait", s: now(), e: null }],
    total: 0, payment: null,
  };
  S.bookings.unshift(b);
  S.carStatus[carId] = "booked";
  save(); closeSheet();
  toast("Машина забронирована");
  refresh();
}
function closeSeg(b) { const s = b.segments[b.segments.length - 1]; if (s && s.e == null) s.e = now(); }
function pauseBooking(b) {
  b.resumeTo = b.status === "trip" ? "trip" : "wait";
  closeSeg(b); b.segments.push({ t: "pause", s: now(), e: null });
  b.status = "paused"; save(); toast("Бронь на паузе"); refresh();
}
function resumeBooking(b) {
  closeSeg(b); b.segments.push({ t: b.resumeTo, s: now(), e: null });
  b.status = b.resumeTo === "trip" ? "trip" : "waiting"; save(); toast("Пауза снята"); refresh();
}
function startTrip(b) {
  closeSeg(b); b.segments.push({ t: "trip", s: now(), e: null });
  b.status = "trip"; S.carStatus[b.carId] = "rented"; save(); toast("Поездка началась"); refresh();
}
function finish(b, kind) {
  closeSeg(b);
  b.status = kind; b.ended = now();
  b.total = cost(b).total;
  delete S.carStatus[b.carId];
  if (b.total > 0) b.payment = { status: "Ожидает оплаты" };
  save(); refresh();
  if (b.total > 0) openPay(b.id);
  else toast(kind === "cancelled" ? "Бронь отменена бесплатно" : "Поездка завершена");
}

function renderBooking(tick = false) {
  const el = $("#booking");
  const b = active();
  const debt = !b && unpaid();
  if (!b && !debt) { el.hidden = true; el.dataset.key = ""; return; }
  el.hidden = false;
  if (debt) {
    el.dataset.key = ""; el.className = "booking";
    el.innerHTML = `<div class="bk-line"><div><b>Поездка не оплачена</b><small>${money(debt.total)}</small></div>
      <button class="btn small" id="bk-pay" type="button">Оплатить</button></div>`;
    $("#bk-pay").onclick = () => openPay(debt.id);
    return;
  }
  const car = carById(b.carId), m = modelOf(car), c = cost(b), t = b.tariff;
  const seg = b.segments[b.segments.length - 1];
  const segTime = now() - seg.s;
  let title, timer, hint;
  if (b.status === "waiting") {
    const left = t.freeWait * 60000 - c.wait;
    title = "Машина ждёт вас";
    timer = left > 0 ? fmtDur(left) : "+" + fmtDur(-left);
    hint = left > 0 ? "бесплатное ожидание" : "платное ожидание, " + money(t.pause) + "/мин";
  } else if (b.status === "paused") {
    title = "Бронь на паузе"; timer = fmtDur(segTime); hint = money(t.pause) + " за минуту паузы";
  } else {
    title = "В пути"; timer = fmtDur(c.trip); hint = money(t.drive) + " за минуту";
  }
  const key = b.id + b.status + (b.status === "waiting" && c.wait > t.freeWait * 60000);
  if (tick && el.dataset.key === key) {
    el.querySelector(".bk-timer span").textContent = timer;
    el.querySelector(".bk-sum b").textContent = money(c.total);
    return;
  }
  el.dataset.key = key;
  el.className = "booking st-" + b.status;
  el.innerHTML = `
    <div class="bk-top">
      <div><small>${esc(m.brand)} ${esc(m.name)} · ${car.plate}</small><b>${title}</b></div>
      <div class="bk-sum"><small>сейчас</small><b>${money(c.total)}</b></div>
    </div>
    <div class="bk-timer"><span>${timer}</span><small>${hint}</small></div>
    <div class="bk-actions">
      ${b.status === "waiting" ? `<button class="btn ghost" data-a="pause" type="button">Пауза</button><button class="btn" data-a="start" type="button">Начать поездку</button>` : ""}
      ${b.status === "paused" ? `<button class="btn" data-a="resume" type="button">Продолжить</button>` : ""}
      ${b.status === "trip" ? `<button class="btn ghost" data-a="pause" type="button">Пауза</button><button class="btn" data-a="end" type="button">Завершить</button>` : ""}
    </div>
    ${b.status === "waiting" ? `<button class="bk-cancel" data-a="cancel" type="button">Отменить бронь</button>` : ""}`;
  el.querySelectorAll("[data-a]").forEach((btn) => btn.addEventListener("click", () => {
    const a = btn.dataset.a;
    if (a === "start") startTrip(b);
    if (a === "pause") pauseBooking(b);
    if (a === "resume") resumeBooking(b);
    if (a === "cancel") confirmEnd(b, "cancelled");
    if (a === "end") confirmEnd(b, "done");
  }));
}
function confirmEnd(b, kind) {
  const c = cost(b);
  openSheet(`
    <h2>${kind === "done" ? "Завершить поездку?" : "Отменить бронь?"}</h2>
    <p class="muted">${kind === "cancelled" && c.total === 0 ? "Бесплатное ожидание ещё не кончилось, отмена ничего не стоит." : "К оплате будет " + money(c.total) + "."}</p>
    <button class="btn" id="yes" type="button">${kind === "done" ? "Завершить" : "Отменить бронь"}</button>
    <button class="btn ghost" id="no" type="button">Назад</button>`,
    (sh) => { sh.querySelector("#yes").onclick = () => { closeSheet(); finish(b, kind); }; sh.querySelector("#no").onclick = closeSheet; });
}

// ---------- оплата ----------
function breakdown(b) {
  const c = cost(b), t = b.tariff, rows = [];
  if (c.trip) rows.push(["В пути, " + fmtMin(c.trip), c.parts.trip]);
  if (c.pause) rows.push(["Пауза, " + fmtMin(c.pause), c.parts.pause]);
  if (c.paidWait) rows.push(["Платное ожидание, " + fmtMin(c.paidWait), c.parts.wait]);
  rows.push(["Бесплатное ожидание, до " + t.freeWait + " мин", 0]);
  return rows.map(([k, v]) => `<div><span>${k}</span><span>${money(v)}</span></div>`).join("");
}
function openPay(bid) {
  const b = S.bookings.find((x) => x.id === bid);
  if (!S.cards.length) {
    openSheet(`<h2>Оплата ${money(b.total)}</h2><p class="muted">Привяжите карту, чтобы оплатить поездку.</p><button class="btn" id="add" type="button">Привязать карту</button>`,
      (sh) => (sh.querySelector("#add").onclick = () => addCard(() => openPay(bid))));
    return;
  }
  const sel = mainCard().id;
  openSheet(`
    <h2>Оплата поездки</h2>
    <div class="receipt">${breakdown(b)}<div class="total"><span>Итого</span><span>${money(b.total)}</span></div></div>
    <fieldset class="cards-pick"><legend>Карта</legend>
      ${S.cards.map((c) => `<label><input type="radio" name="card" value="${c.id}" ${c.id === sel ? "checked" : ""}> ${c.brand} •••• ${c.mask}</label>`).join("")}
    </fieldset>
    <p id="pay-error" class="error" hidden></p>
    <button class="btn" id="pay" type="button">Оплатить ${money(b.total)}</button>
    <button class="btn text" id="later" type="button">Оплатить позже</button>`,
    (sh) => {
      sh.querySelector("#later").onclick = closeSheet;
      sh.querySelector("#pay").onclick = (e) => {
        const card = S.cards.find((c) => c.id === sh.querySelector("input[name=card]:checked").value);
        const btn = e.currentTarget; btn.disabled = true; btn.textContent = "Проводим платёж…";
        setTimeout(() => {
          const ok = card.mask !== "0002";
          const p = { id: uid(), bookingId: b.id, amount: b.total, date: Date.now(), card: card.brand + " •••• " + card.mask, purpose: b.status === "cancelled" ? "Ожидание" : "Поездка", status: ok ? "Успешно" : "Отклонён" };
          S.payments.unshift(p);
          b.payment = { status: p.status, id: p.id, card: p.card };
          save(); refresh();
          if (ok) {
            openSheet(`<div class="done-mark" aria-hidden="true"></div><h2>Оплачено ${money(b.total)}</h2><p class="muted">Списано с карты ${esc(p.card)}. Чек в разделе «Поездки».</p><button class="btn" id="ok" type="button">Готово</button>`,
              (s2) => (s2.querySelector("#ok").onclick = closeSheet));
          } else {
            btn.disabled = false; btn.textContent = "Оплатить " + money(b.total);
            const er = sh.querySelector("#pay-error");
            er.hidden = false; er.textContent = "Банк отклонил платёж по карте •••• " + card.mask + ". Выберите другую карту или привяжите новую.";
          }
        }, 1200);
      };
    });
}

// ---------- поездки ----------
const STATUS = { waiting: "Ожидание", paused: "На паузе", trip: "В пути", done: "Завершена", cancelled: "Отменена" };
function renderTrips() {
  const el = $("#trips");
  if (!S.bookings.length) {
    el.innerHTML = `<div class="empty"><p>Поездок пока нет. Выберите машину на карте, чтобы забронировать первую.</p><button class="btn ghost" id="to-map" type="button">Открыть карту</button></div>`;
    $("#to-map").onclick = () => switchTab("map");
    return;
  }
  el.innerHTML = S.bookings.map((b) => {
    const car = carById(b.carId), m = modelOf(car), c = cost(b);
    const pauses = b.segments.filter((s) => s.t === "pause").length;
    const d = new Date(b.created);
    const pay = b.payment ? `<span class="pay pay-${b.payment.status === "Успешно" ? "ok" : "no"}">${b.payment.status}</span>` : "";
    return `<details class="trip">
      <summary>
        ${carIcon(m.cls)}
        <span class="row-main"><b>${esc(m.brand)} ${esc(m.name)}</b><small>${d.toLocaleDateString("ru-RU", { day: "numeric", month: "long" })}, ${d.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })} · ${STATUS[b.status]}</small></span>
        <span class="row-side"><b>${money(b.total || c.total)}</b>${pay}</span>
      </summary>
      <div class="receipt">${breakdown(b)}</div>
      <p class="muted small">Бронь ${b.id} · ${car.plate} · тариф «${b.tariff.name}» · пауз: ${pauses}${b.payment && b.payment.card ? " · " + esc(b.payment.card) : ""}</p>
      ${b.payment && b.payment.status !== "Успешно" ? `<button class="btn small" data-pay="${b.id}" type="button">Оплатить</button>` : ""}
    </details>`;
  }).join("");
  el.querySelectorAll("[data-pay]").forEach((x) => (x.onclick = () => openPay(x.dataset.pay)));
}

// ---------- профиль ----------
function renderProfile() {
  const u = S.user, l = S.license, st = S.settings;
  const initials = u.name.trim().split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase() || "?";
  $("#profile").innerHTML = `
    <div class="me-head"><span class="avatar">${esc(initials)}</span><div><h1>${esc(u.name)}</h1><p class="muted">${esc(u.phone)}</p></div></div>

    <h2>Данные</h2>
    <form id="f-user" class="card form">
      <label>Имя<input name="name" value="${esc(u.name)}" required autocomplete="name"></label>
      <label>Телефон<input name="phone" value="${esc(u.phone)}" required inputmode="tel" autocomplete="tel"></label>
      <label>Email<input name="email" type="email" value="${esc(u.email)}" required autocomplete="email"></label>
      <label>Дата рождения<input name="birth" type="date" value="${esc(u.birth)}"></label>
      <button class="btn small" type="submit">Сохранить</button>
    </form>

    <h2>Водительское удостоверение</h2>
    <div class="card lic">
      <div><b>${esc(l.number)}</b><small>действует до ${new Date(l.expires).toLocaleDateString("ru-RU")}</small></div>
      <span class="pay pay-ok">${esc(l.status)}</span>
    </div>

    <h2>Карты</h2>
    <div class="card">
      ${S.cards.map((c) => `<div class="card-row"><span class="brand-${c.brand.toLowerCase()}">${c.brand}</span><b>•••• ${c.mask}</b><small>${c.exp}</small>
        ${c.main ? `<span class="pay pay-ok">Основная</span>` : `<button class="btn text small" data-main="${c.id}" type="button">Сделать основной</button>`}
        <button class="btn text small danger" data-del="${c.id}" type="button" aria-label="Удалить карту ${c.mask}">Удалить</button></div>`).join("") || `<p class="muted">Карт нет.</p>`}
      <button class="btn ghost small" id="add-card" type="button">Привязать карту</button>
    </div>

    <h2>Настройки</h2>
    <div class="card form">
      <label>Город<select id="s-city"><option>Тбилиси</option><option disabled>Батуми - скоро</option></select></label>
      <fieldset class="toggles"><legend>Уведомления</legend>
        ${[["push", "Push"], ["sms", "SMS"], ["email", "Email"]].map(([k, n]) => `<label class="tg"><span>${n}</span><input type="checkbox" data-notif="${k}" ${st.notif[k] ? "checked" : ""}></label>`).join("")}
      </fieldset>
      <label>Скорость времени в демо<select id="s-speed">
        ${[1, 10, 60].map((x) => `<option value="${x}" ${S.clock.speed === x ? "selected" : ""}>${x === 1 ? "Обычная" : "×" + x}</option>`).join("")}
      </select></label>
      <small class="muted">Ускорение помогает быстро посмотреть платное ожидание и стоимость поездки.</small>
      <button class="btn text small danger" id="reset" type="button">Сбросить демо-данные</button>
    </div>`;

  $("#f-user").onsubmit = (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    Object.assign(S.user, Object.fromEntries(f));
    save(); renderProfile(); toast("Данные сохранены");
  };
  document.querySelectorAll("[data-main]").forEach((x) => (x.onclick = () => { S.cards.forEach((c) => (c.main = c.id === x.dataset.main)); save(); renderProfile(); }));
  document.querySelectorAll("[data-del]").forEach((x) => (x.onclick = () => {
    const c = S.cards.find((k) => k.id === x.dataset.del);
    openSheet(`<h2>Удалить карту •••• ${c.mask}?</h2><p class="muted">Её можно будет привязать снова.</p><button class="btn" id="yes" type="button">Удалить</button><button class="btn ghost" id="no" type="button">Назад</button>`,
      (sh) => { sh.querySelector("#no").onclick = closeSheet; sh.querySelector("#yes").onclick = () => {
        S.cards = S.cards.filter((k) => k.id !== c.id);
        if (S.cards.length && !S.cards.some((k) => k.main)) S.cards[0].main = true;
        save(); closeSheet(); renderProfile(); toast("Карта удалена"); }; });
  }));
  $("#add-card").onclick = () => addCard();
  document.querySelectorAll("[data-notif]").forEach((x) => (x.onchange = () => { S.settings.notif[x.dataset.notif] = x.checked; save(); }));
  $("#s-speed").onchange = (e) => { setSpeed(Number(e.target.value)); toast(S.clock.speed === 1 ? "Обычная скорость" : "Время идёт в " + S.clock.speed + " раз быстрее"); };
  $("#reset").onclick = () => { S = defaultState(); save(); refresh(); renderProfile(); toast("Демо-данные сброшены"); };
}

// ---------- привязка карты ----------
function luhn(n) {
  let sum = 0;
  [...n].reverse().forEach((d, i) => { let x = +d; if (i % 2) { x *= 2; if (x > 9) x -= 9; } sum += x; });
  return sum % 10 === 0;
}
function addCard(after) {
  openSheet(`
    <h2>Привязать карту</h2>
    <p class="muted">Это демо, деньги не списываются. Карта 4242 4242 4242 4242 проходит оплату, 4000 0000 0000 0002 - получает отказ банка.</p>
    <form id="f-card" class="form" novalidate>
      <label>Номер карты<input name="num" inputmode="numeric" autocomplete="off" placeholder="0000 0000 0000 0000" maxlength="19"></label>
      <div class="two">
        <label>Срок<input name="exp" inputmode="numeric" placeholder="ММ/ГГ" maxlength="5" autocomplete="off"></label>
        <label>CVC<input name="cvc" inputmode="numeric" placeholder="123" maxlength="3" autocomplete="off"></label>
      </div>
      <p class="error" id="card-error" hidden></p>
      <button class="btn" type="submit">Привязать</button>
    </form>`, (sh) => {
    const f = sh.querySelector("#f-card");
    f.num.oninput = () => (f.num.value = f.num.value.replace(/\D/g, "").slice(0, 16).replace(/(\d{4})(?=\d)/g, "$1 "));
    f.exp.oninput = () => { const v = f.exp.value.replace(/\D/g, "").slice(0, 4); f.exp.value = v.length > 2 ? v.slice(0, 2) + "/" + v.slice(2) : v; };
    f.cvc.oninput = () => (f.cvc.value = f.cvc.value.replace(/\D/g, "").slice(0, 3));
    f.onsubmit = (e) => {
      e.preventDefault();
      const num = f.num.value.replace(/\s/g, ""), [mm, yy] = f.exp.value.split("/").map(Number);
      const er = sh.querySelector("#card-error");
      const fail = (t, field) => { er.hidden = false; er.textContent = t; field.focus(); };
      if (num.length !== 16 || !luhn(num)) return fail("Проверьте номер карты: в нём 16 цифр, и он должен быть настоящим номером карты.", f.num);
      const d = new Date(), expOk = mm >= 1 && mm <= 12 && (2000 + yy > d.getFullYear() || (2000 + yy === d.getFullYear() && mm >= d.getMonth() + 1));
      if (!expOk) return fail("Срок действия указан неверно или карта уже истекла.", f.exp);
      if (f.cvc.value.length !== 3) return fail("CVC - три цифры на обороте карты.", f.cvc);
      const brand = num[0] === "4" ? "Visa" : num[0] === "5" || num[0] === "2" ? "Mastercard" : "Card";
      S.cards.forEach((c) => (c.main = false));
      S.cards.push({ id: "c" + uid(), mask: num.slice(-4), brand, exp: f.exp.value, main: true });
      save(); closeSheet(); renderProfile(); toast("Карта •••• " + num.slice(-4) + " привязана");
      after && setTimeout(after, 250);
    };
  });
}

// ---------- фильтры (шторка) ----------
function openFilters() {
  const f = JSON.parse(JSON.stringify(S.filters));
  const chip = (group, val, label, on) => `<button type="button" class="chip ${on ? "on" : ""}" aria-pressed="${on}" data-g="${group}" data-v="${val}">${label}</button>`;
  const draw = () => {
    const n = CARS.filter((c) => carStatus(c) === "free" && passesWith(c, f)).length;
    openSheet(`
      <h2>Фильтры</h2>
      <h3>Класс</h3><div class="chips">${Object.values(TARIFFS).map((t) => chip("cls", t.id, t.name, f.cls.includes(t.id))).join("")}</div>
      <h3>Коробка</h3><div class="chips">${chip("gear", "any", "Любая", f.gear === "any")}${chip("gear", "auto", "Автомат", f.gear === "auto")}${chip("gear", "manual", "Механика", f.gear === "manual")}</div>
      <h3>Мест</h3><div class="chips">${chip("seats", "any", "Любое", f.seats === "any")}${chip("seats", "7", "7 мест", f.seats === "7")}</div>
      <h3>Двигатель</h3><div class="chips">${Object.entries(FUEL).map(([k, v]) => chip("fuel", k, v, f.fuel.includes(k))).join("")}</div>
      <h3>Топливо или заряд от ${f.minFuel}%</h3>
      <input type="range" id="minfuel" min="0" max="90" step="10" value="${f.minFuel}" aria-label="Минимальный уровень топлива">
      <button class="btn" id="apply" type="button" ${n ? "" : "disabled"}>${n ? "Показать " + n + " " + plural(n, "машину", "машины", "машин") : "Нет подходящих машин"}</button>
      <button class="btn text" id="clear" type="button">Сбросить</button>`, (sh) => {
      sh.querySelectorAll("[data-g]").forEach((b) => (b.onclick = () => {
        const g = b.dataset.g, v = b.dataset.v;
        if (g === "cls" || g === "fuel") f[g] = f[g].includes(v) ? f[g].filter((x) => x !== v) : [...f[g], v];
        else f[g] = v;
        draw(); sh.querySelector(`[data-g="${g}"][data-v="${v}"]`)?.focus();
      }));
      sh.querySelector("#minfuel").onchange = (e) => { f.minFuel = +e.target.value; draw(); sh.querySelector("#minfuel").focus(); };
      sh.querySelector("#apply").onclick = () => { S.filters = f; save(); closeSheet(); refresh(); };
      sh.querySelector("#clear").onclick = () => { f.cls = []; f.fuel = []; f.gear = "any"; f.seats = "any"; f.minFuel = 0; draw(); };
    });
  };
  draw();
}
function passesWith(car, f) { const keep = S.filters; S.filters = f; const r = passes(car); S.filters = keep; return r; }
function plural(n, one, few, many) { const a = n % 10, b = n % 100; return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many; }

// ---------- навигация ----------
function switchTab(name) {
  document.querySelectorAll(".tab").forEach((t) => (t.hidden = t.id !== "tab-" + name));
  document.querySelectorAll(".tabbar button").forEach((b) => b.classList.toggle("active", b.dataset.tab === name));
  if (name === "map") setTimeout(() => map.invalidateSize(), 50);
  if (name === "trips") renderTrips();
  if (name === "profile") renderProfile();
}
function refresh() {
  renderMarkers();
  renderList();
  renderBooking();
  const n = filterCount();
  const badge = $("#filter-count"); badge.hidden = !n; badge.textContent = n;
  if (!$("#tab-trips").hidden) renderTrips();
}

document.querySelectorAll(".tabbar button").forEach((b) => (b.onclick = () => switchTab(b.dataset.tab)));
$("#btn-filters").onclick = openFilters;
$("#btn-view").onclick = () => {
  listMode = !listMode;
  $("#list").hidden = !listMode;
  $("#btn-view").textContent = listMode ? "На карте" : "Списком";
};
$("#list").addEventListener("click", (e) => {
  const r = e.target.closest("[data-car]");
  if (r) openCar(+r.dataset.car);
  if (e.target.id === "reset-filters") { S.filters = defaultState().filters; save(); refresh(); }
});
$("#backdrop").onclick = closeSheet;
document.addEventListener("keydown", (e) => e.key === "Escape" && !$("#sheet").hidden && closeSheet());

initMap();
refresh();
setInterval(() => { if (active()) renderBooking(true); }, 1000);
