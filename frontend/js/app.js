"use strict";

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const DAYS = ["Poniedziałek", "Wtorek", "Środa", "Czwartek", "Piątek", "Sobota", "Niedziela"];
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const pln = n => new Intl.NumberFormat("pl-PL", { style: "currency", currency: "PLN", maximumFractionDigits: 0 }).format(n);
// local date as YYYY-MM-DD (toISOString would use UTC and can show yesterday)
// "2026-12-02" -> "środa, 2 grudnia"
const niceDate = iso => new Date(`${iso}T12:00`).toLocaleDateString("pl-PL", { weekday: "long", day: "numeric", month: "long" });
const isoDate = d =>`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

async function api(path, options = {}) {
  const res = await fetch(path, {
    ...options,
    headers: options.body ? { "Content-Type": "application/json" } : undefined,
  });
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    // FastAPI: detail is a string for HTTPException, a list for validation errors
    const detail = data?.detail;
    const message = Array.isArray(detail) ? detail.map(d => `${d.loc.at(-1)}: ${d.msg}`).join(", ") : detail;
    throw new Error(message || `Błąd ${res.status}`);
  }
  return data;
}

/* ---------- mobile menu ---------- */
const burger = $(".burger"), links = $("#links");
burger.addEventListener("click", () => {
  const open = links.classList.toggle("open");
  burger.setAttribute("aria-expanded", open);
});
links.addEventListener("click", e => {
  if (e.target.tagName === "A") { links.classList.remove("open"); burger.setAttribute("aria-expanded", false); }
});

/* ---------- opening hours + "open now" ---------- */
async function initHours() {
  const hours = await api("/api/hours");
  const now = new Date();
  const today = (now.getDay() + 6) % 7; // JS: Sunday = 0, API: Monday = 0
  $("#hours").innerHTML = hours.map(h =>
    `<tr class="${h.weekday === today ? "today" : ""}"><td>${DAYS[h.weekday]}</td><td>${h.open} – ${h.close}</td></tr>`).join("");

  const t = hours[today];
  const hm = now.toTimeString().slice(0, 5); // "HH:MM" strings compare correctly
  const isOpen = hm >= t.open && hm < t.close;
  const status = $("#openStatus");
  status.textContent = isOpen ? `Otwarte do ${t.close}` : `Zamknięte · dziś ${t.open}–${t.close}`;
  status.style.setProperty("--dot", isOpen ? "#3c9a3a" : "#c0392b");
}

/* ---------- menu ---------- */
const menuState = { category: "", q: "", tags: new Set() };
let searchTimer;

async function initMenu() {
  const categories = await api("/api/menu/categories");
  const order = ["kawa", "herbata", "śniadania", "lunch", "ciasta"];
  categories.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  $("#catTabs").innerHTML = [["", "Wszystko"], ...categories.map(c => [c, c])]
    .map(([value, label], i) => `<button type="button" role="tab" data-cat="${esc(value)}" aria-selected="${i === 0}">${esc(label)}</button>`)
    .join("");
  loadMenu();
}

async function loadMenu() {
  const params = new URLSearchParams();
  if (menuState.category) params.set("category", menuState.category);
  if (menuState.q) params.set("q", menuState.q);
  const grid = $("#menuGrid");
  try {
    let items = await api(`/api/menu?${params}`);
    // several diet chips can be active at once: an item must have all of them
    items = items.filter(item => [...menuState.tags].every(tag => item.tags.includes(tag)));
    grid.innerHTML = items.length
      ? items.map(item => `
        <article class="item">
          <div class="ph"><img loading="lazy" src="${esc(item.image_url)}" alt="${esc(item.name)}"></div>
          <div class="body">
            <header><h3>${esc(item.name)}</h3><span class="price">${pln(item.price)}</span></header>
            <p>${esc(item.description)}</p>
            <div class="badges">
              ${item.tags.map(t => `<span class="badge diet">${esc(t)}</span>`).join("")}
              ${item.allergens.length ? `<span class="badge" title="Alergeny">⚠ ${esc(item.allergens.join(", "))}</span>` : ""}
            </div>
          </div>
        </article>`).join("")
      : `<p class="empty">Nic nie znaleźliśmy. Zmień filtry.</p>`;
  } catch (e) {
    grid.innerHTML = `<p class="msg err">Nie udało się wczytać menu: ${esc(e.message)}</p>`;
  }
}

$("#catTabs").addEventListener("click", e => {
  const btn = e.target.closest("[data-cat]");
  if (!btn) return;
  $$("#catTabs button").forEach(b => b.setAttribute("aria-selected", b === btn));
  menuState.category = btn.dataset.cat;
  loadMenu();
});

$("#tagChips").addEventListener("click", e => {
  const btn = e.target.closest("[data-tag]");
  if (!btn) return;
  const on = btn.getAttribute("aria-pressed") !== "true";
  btn.setAttribute("aria-pressed", on);
  on ? menuState.tags.add(btn.dataset.tag) : menuState.tags.delete(btn.dataset.tag);
  loadMenu();
});

// debounce: wait until the user stops typing instead of calling the API on every key
$("#search").addEventListener("input", e => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => { menuState.q = e.target.value.trim(); loadMenu(); }, 300);
});

/* ---------- reservation ---------- */
const bookForm = $("#bookForm"), dayInput = $("#day"), guestsInput = $("#guests");
const slotsBox = $("#slots"), details = $("#details"), bookMsg = $("#bookMsg");
let chosenSlot = null;

function initDates() {
  const today = new Date();
  const max = new Date(); max.setDate(max.getDate() + 60);
  dayInput.min = isoDate(today);
  dayInput.max = isoDate(max);
  dayInput.value = isoDate(today);
}

async function loadSlots() {
  chosenSlot = null;
  details.hidden = true;
  bookMsg.textContent = "";
  slotsBox.innerHTML = "<p>Sprawdzam wolne godziny…</p>";
  try {
    const data = await api(`/api/slots?day=${dayInput.value}&guests=${guestsInput.value}`);
    if (!data.open) { slotsBox.innerHTML = "<p>Tego dnia jesteśmy zamknięci.</p>"; return; }
    slotsBox.innerHTML = data.slots.length
      ? data.slots.map(s => `<button type="button" role="radio" aria-checked="false" data-slot="${s}">${s}</button>`).join("")
      : "<p>Brak wolnych stolików. Wybierz inny dzień.</p>";
  } catch (e) {
    slotsBox.innerHTML = `<p class="msg err">${esc(e.message)}</p>`;
  }
}

slotsBox.addEventListener("click", e => {
  const btn = e.target.closest("[data-slot]");
  if (!btn) return;
  $$("button", slotsBox).forEach(b => b.setAttribute("aria-checked", b === btn));
  chosenSlot = btn.dataset.slot;
  details.hidden = false;
  details.querySelector("input").focus();
});

dayInput.addEventListener("change", loadSlots);
guestsInput.addEventListener("change", loadSlots);

bookForm.addEventListener("submit", async e => {
  e.preventDefault();
  if (!chosenSlot) { bookMsg.className = "msg err"; bookMsg.textContent = "Wybierz godzinę."; return; }
  if (!bookForm.reportValidity()) return;

  const form = new FormData(bookForm);
  const body = {
    day: dayInput.value,
    start: chosenSlot,
    guests: Number(guestsInput.value),
    name: form.get("name").trim(),
    email: form.get("email").trim(),
    phone: form.get("phone").trim() || null,
    note: form.get("note").trim() || null,
    consent: form.get("consent") === "on",   // the API refuses a booking without consent (422)
  };
  const btn = $("#bookBtn");
  btn.disabled = true;
  bookMsg.className = "msg";
  bookMsg.textContent = "Zapisuję…";
  try {
    const r = await api("/api/reservations", { method: "POST", body: JSON.stringify(body) });
    bookMsg.innerHTML = `<div class="ok-box">
      <p>Gotowe! Czekamy na Ciebie <b>${niceDate(r.day)}</b> o <b>${r.start.slice(0, 5)}</b>, stolik: ${esc(r.table)} (${esc(r.area)}).</p>
      <p>Twój kod rezerwacji:</p><p class="code">${r.code}</p>
      <p><small>Zapisz go. Z kodem i e-mailem sprawdzisz lub odwołasz rezerwację.</small></p></div>`;
    bookForm.reset();
    initDates();
    details.hidden = true;
    slotsBox.innerHTML = "";
  } catch (err) {
    bookMsg.className = "msg err";
    bookMsg.textContent = err.message;
    if (err.message.includes("No free table")) loadSlots(); // someone was faster, refresh the list
    if (err.message.includes("consent")) bookMsg.textContent = "Zaznacz zgodę na przetwarzanie danych.";
  } finally {
    btn.disabled = false;
  }
});

/* ---------- find / cancel ---------- */
const findForm = $("#findForm"), found = $("#found");

function showReservation(r, code, email) {
  found.className = "msg";
  found.innerHTML = r.cancelled
    ? `<div class="ok-box">Rezerwacja <b>${r.code}</b> na ${niceDate(r.day)}, ${r.start.slice(0, 5)} jest <b>odwołana</b>.</div>`
    : `<div class="ok-box"><p><b>${esc(r.name)}</b>, ${niceDate(r.day)},${r.start.slice(0, 5)}–${r.end.slice(0, 5)}, ${r.guests} os., stolik ${esc(r.table)}.</p>
       <div class="actions"><button type="button" class="btn btn-ghost" id="cancelBtn">Odwołaj rezerwację</button>
       <button type="button" class="btn btn-danger" id="deleteBtn">Usuń moje dane</button></div></div>`;
  // right to erasure: removes the reservation and all personal data from the database
  $("#deleteBtn")?.addEventListener("click", async () => {
    if (!confirm("Usunąć rezerwację i wszystkie Twoje dane? Tej operacji nie można cofnąć.")) return;
    try {
      await api(`/api/reservations/${encodeURIComponent(code)}?${new URLSearchParams({ email })}`, { method: "DELETE" });
      found.className = "msg";
      found.innerHTML = `<div class="ok-box">Twoje dane zostały usunięte.</div>`;
      loadSlots();
    } catch (err) {
      found.className = "msg err";
      found.textContent = err.message;
    }
  });
  $("#cancelBtn")?.addEventListener("click", async () => {
    if (!confirm("Na pewno odwołać rezerwację?")) return;
    try {
      const params = new URLSearchParams({ email });
      const updated = await api(`/api/reservations/${encodeURIComponent(code)}/cancel?${params}`, { method: "POST" });
      showReservation(updated, code, email);
      loadSlots();
    } catch (err) {
      found.className = "msg err";
      found.textContent = err.message;
    }
  });
}

findForm.addEventListener("submit", async e => {
  e.preventDefault();
  if (!findForm.reportValidity()) return;
  const code = findForm.code.value.trim().toUpperCase();
  const email = findForm.email.value.trim();
  try {
    const r = await api(`/api/reservations/${encodeURIComponent(code)}?${new URLSearchParams({ email })}`);
    showReservation(r, code, email);
  } catch (err) {
    found.className = "msg err";
    found.textContent = err.message === "Reservation not found" ? "Nie znaleziono rezerwacji. Sprawdź kod i e-mail." : err.message;
  }
});

/* ---------- start ---------- */
initDates();
initHours().catch(() => {});
initMenu();
loadSlots();
