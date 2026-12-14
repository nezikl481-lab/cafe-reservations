// Guest page: opening hours, menu with filters, table booking, find / cancel / delete a reservation.

import { $, $$, errorMessage, esc, isoDate, messageOf } from "./dom.js";
import type { ApiError, MenuItem, NewReservation, OpeningHours, Reservation, Slots } from "./types.js";

const DAYS = ["Poniedziałek", "Wtorek", "Środa", "Czwartek", "Piątek", "Sobota", "Niedziela"];
const pln = (n: number): string =>
  new Intl.NumberFormat("pl-PL", { style: "currency", currency: "PLN", maximumFractionDigits: 0 }).format(n);
// "2026-12-02" -> "środa, 2 grudnia"
const niceDate = (iso: string): string =>
  new Date(`${iso}T12:00`).toLocaleDateString("pl-PL", { weekday: "long", day: "numeric", month: "long" });

/** fetch + JSON + FastAPI errors. The type parameter says what the endpoint returns. */
async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    ...options,
    headers: options.body ? { "Content-Type": "application/json" } : undefined,
  });
  const data: unknown = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw new Error(errorMessage(data as ApiError | null, res.status));
  return data as T;
}

/* ---------- mobile menu ---------- */
const burger = $<HTMLButtonElement>(".burger");
const links = $("#links");
burger.addEventListener("click", () => {
  const open = links.classList.toggle("open");
  burger.setAttribute("aria-expanded", String(open));
});
links.addEventListener("click", (e) => {
  if ((e.target as HTMLElement).tagName === "A") {
    links.classList.remove("open");
    burger.setAttribute("aria-expanded", "false");
  }
});

/* ---------- opening hours + "open now" ---------- */
async function initHours(): Promise<void> {
  const hours = await api<OpeningHours[]>("/api/hours");
  const now = new Date();
  const today = (now.getDay() + 6) % 7; // JS: Sunday = 0, API: Monday = 0
  $("#hours").innerHTML = hours
    .map(
      (h) =>
        `<tr class="${h.weekday === today ? "today" : ""}"><td>${DAYS[h.weekday]}</td><td>${h.open} – ${h.close}</td></tr>`,
    )
    .join("");

  const t = hours[today];
  if (!t) return;
  const hm = now.toTimeString().slice(0, 5); // "HH:MM" strings compare correctly
  const isOpen = hm >= t.open && hm < t.close;
  const status = $("#openStatus");
  status.textContent = isOpen ? `Otwarte do ${t.close}` : `Zamknięte · dziś ${t.open}–${t.close}`;
  status.style.setProperty("--dot", isOpen ? "#3c9a3a" : "#c0392b");
}

/* ---------- menu ---------- */
interface MenuState {
  category: string;
  q: string;
  tags: Set<string>;
}
const menuState: MenuState = { category: "", q: "", tags: new Set() };
let searchTimer: number | undefined;

async function initMenu(): Promise<void> {
  const categories = await api<string[]>("/api/menu/categories");
  const order = ["kawa", "herbata", "śniadania", "lunch", "ciasta"];
  categories.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  const tabs: [string, string][] = [["", "Wszystko"], ...categories.map((c): [string, string] => [c, c])];
  $("#catTabs").innerHTML = tabs
    .map(
      ([value, label], i) =>
        `<button type="button" role="tab" data-cat="${esc(value)}" aria-selected="${i === 0}">${esc(label)}</button>`,
    )
    .join("");
  void loadMenu();
}

function menuCard(item: MenuItem): string {
  return `
    <article class="item">
      <div class="ph"><img loading="lazy" src="${esc(item.image_url)}" alt="${esc(item.name)}"></div>
      <div class="body">
        <header><h3>${esc(item.name)}</h3><span class="price">${pln(item.price)}</span></header>
        <p>${esc(item.description)}</p>
        <div class="badges">
          ${item.tags.map((t) => `<span class="badge diet">${esc(t)}</span>`).join("")}
          ${item.allergens.length ? `<span class="badge" title="Alergeny">⚠ ${esc(item.allergens.join(", "))}</span>` : ""}
        </div>
      </div>
    </article>`;
}

async function loadMenu(): Promise<void> {
  const params = new URLSearchParams();
  if (menuState.category) params.set("category", menuState.category);
  if (menuState.q) params.set("q", menuState.q);
  const grid = $("#menuGrid");
  try {
    const items = (await api<MenuItem[]>(`/api/menu?${params}`))
      // several diet chips can be active at once: an item must have all of them
      .filter((item) => [...menuState.tags].every((tag) => item.tags.includes(tag)));
    grid.innerHTML = items.length
      ? items.map(menuCard).join("")
      : `<p class="empty">Nic nie znaleźliśmy. Zmień filtry.</p>`;
  } catch (err) {
    grid.innerHTML = `<p class="msg err">Nie udało się wczytać menu: ${esc(messageOf(err))}</p>`;
  }
}

$("#catTabs").addEventListener("click", (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLElement>("[data-cat]");
  if (!btn) return;
  $$("#catTabs button").forEach((b) => b.setAttribute("aria-selected", String(b === btn)));
  menuState.category = btn.dataset.cat ?? "";
  void loadMenu();
});

$("#tagChips").addEventListener("click", (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLElement>("[data-tag]");
  const tag = btn?.dataset.tag;
  if (!btn || !tag) return;
  const on = btn.getAttribute("aria-pressed") !== "true";
  btn.setAttribute("aria-pressed", String(on));
  if (on) menuState.tags.add(tag);
  else menuState.tags.delete(tag);
  void loadMenu();
});

// debounce: wait until the user stops typing instead of calling the API on every key
$<HTMLInputElement>("#search").addEventListener("input", (e) => {
  window.clearTimeout(searchTimer);
  const value = (e.target as HTMLInputElement).value.trim();
  searchTimer = window.setTimeout(() => {
    menuState.q = value;
    void loadMenu();
  }, 300);
});

/* ---------- reservation ---------- */
const bookForm = $<HTMLFormElement>("#bookForm");
const dayInput = $<HTMLInputElement>("#day");
const guestsInput = $<HTMLSelectElement>("#guests");
const slotsBox = $("#slots");
const details = $("#details");
const bookMsg = $("#bookMsg");
let chosenSlot: string | null = null;

function initDates(): void {
  const today = new Date();
  const max = new Date();
  max.setDate(max.getDate() + 60);
  dayInput.min = isoDate(today);
  dayInput.max = isoDate(max);
  dayInput.value = isoDate(today);
}

async function loadSlots(): Promise<void> {
  chosenSlot = null;
  details.hidden = true;
  bookMsg.textContent = "";
  slotsBox.innerHTML = "<p>Sprawdzam wolne godziny…</p>";
  try {
    const data = await api<Slots>(`/api/slots?day=${dayInput.value}&guests=${guestsInput.value}`);
    if (!data.open) {
      slotsBox.innerHTML = "<p>Tego dnia jesteśmy zamknięci.</p>";
      return;
    }
    slotsBox.innerHTML = data.slots.length
      ? data.slots
          .map((s) => `<button type="button" role="radio" aria-checked="false" data-slot="${s}">${s}</button>`)
          .join("")
      : "<p>Brak wolnych stolików. Wybierz inny dzień.</p>";
  } catch (err) {
    slotsBox.innerHTML = `<p class="msg err">${esc(messageOf(err))}</p>`;
  }
}

slotsBox.addEventListener("click", (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLElement>("[data-slot]");
  if (!btn) return;
  $$("button", slotsBox).forEach((b) => b.setAttribute("aria-checked", String(b === btn)));
  chosenSlot = btn.dataset.slot ?? null;
  details.hidden = false;
  details.querySelector("input")?.focus();
});

dayInput.addEventListener("change", () => void loadSlots());
guestsInput.addEventListener("change", () => void loadSlots());

/** Read a text field of a form; FormData.get() can also return a File, so check the type. */
const field = (form: FormData, name: string): string => {
  const v = form.get(name);
  return typeof v === "string" ? v.trim() : "";
};

bookForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!chosenSlot) {
    bookMsg.className = "msg err";
    bookMsg.textContent = "Wybierz godzinę.";
    return;
  }
  if (!bookForm.reportValidity()) return;

  const form = new FormData(bookForm);
  const body: NewReservation = {
    day: dayInput.value,
    start: chosenSlot,
    guests: Number(guestsInput.value),
    name: field(form, "name"),
    email: field(form, "email"),
    phone: field(form, "phone") || null,
    note: field(form, "note") || null,
    consent: form.get("consent") === "on", // the API refuses a booking without consent (422)
  };
  const btn = $<HTMLButtonElement>("#bookBtn");
  btn.disabled = true;
  bookMsg.className = "msg";
  bookMsg.textContent = "Zapisuję…";
  try {
    const r = await api<Reservation>("/api/reservations", { method: "POST", body: JSON.stringify(body) });
    bookMsg.innerHTML = `<div class="ok-box">
      <p>Gotowe! Czekamy na Ciebie <b>${niceDate(r.day)}</b> o <b>${r.start.slice(0, 5)}</b>, stolik: ${esc(r.table)} (${esc(r.area)}).</p>
      <p>Twój kod rezerwacji:</p><p class="code">${esc(r.code)}</p>
      <p><small>Zapisz go. Z kodem i e-mailem sprawdzisz lub odwołasz rezerwację.</small></p></div>`;
    bookForm.reset();
    initDates();
    details.hidden = true;
    slotsBox.innerHTML = "";
  } catch (err) {
    const message = messageOf(err);
    bookMsg.className = "msg err";
    bookMsg.textContent = message;
    if (message.includes("No free table")) void loadSlots(); // someone was faster, refresh the list
    if (message.includes("consent")) bookMsg.textContent = "Zaznacz zgodę na przetwarzanie danych.";
  } finally {
    btn.disabled = false;
  }
});

/* ---------- find / cancel / delete ---------- */
const findForm = $<HTMLFormElement>("#findForm");
const found = $("#found");

function showReservation(r: Reservation, code: string, email: string): void {
  const query = new URLSearchParams({ email });
  const url = `/api/reservations/${encodeURIComponent(code)}`;
  found.className = "msg";
  found.innerHTML = r.cancelled
    ? `<div class="ok-box">Rezerwacja <b>${esc(r.code)}</b> na ${niceDate(r.day)}, ${r.start.slice(0, 5)} jest <b>odwołana</b>.</div>`
    : `<div class="ok-box"><p><b>${esc(r.name)}</b>, ${niceDate(r.day)}, ${r.start.slice(0, 5)}–${r.end.slice(0, 5)}, ${r.guests} os., stolik ${esc(r.table)}.</p>
       <div class="actions"><button type="button" class="btn btn-ghost" id="cancelBtn">Odwołaj rezerwację</button>
       <button type="button" class="btn btn-danger" id="deleteBtn">Usuń moje dane</button></div></div>`;

  const fail = (err: unknown): void => {
    found.className = "msg err";
    found.textContent = messageOf(err);
  };
  // right to erasure: removes the reservation and all personal data from the database
  found.querySelector("#deleteBtn")?.addEventListener("click", async () => {
    if (!confirm("Usunąć rezerwację i wszystkie Twoje dane? Tej operacji nie można cofnąć.")) return;
    try {
      await api<null>(`${url}?${query}`, { method: "DELETE" });
      found.className = "msg";
      found.innerHTML = `<div class="ok-box">Twoje dane zostały usunięte.</div>`;
      void loadSlots();
    } catch (err) {
      fail(err);
    }
  });
  found.querySelector("#cancelBtn")?.addEventListener("click", async () => {
    if (!confirm("Na pewno odwołać rezerwację?")) return;
    try {
      const updated = await api<Reservation>(`${url}/cancel?${query}`, { method: "POST" });
      showReservation(updated, code, email);
      void loadSlots();
    } catch (err) {
      fail(err);
    }
  });
}

findForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!findForm.reportValidity()) return;
  const form = new FormData(findForm);
  const code = field(form, "code").toUpperCase();
  const email = field(form, "email");
  try {
    const r = await api<Reservation>(`/api/reservations/${encodeURIComponent(code)}?${new URLSearchParams({ email })}`);
    showReservation(r, code, email);
  } catch (err) {
    const message = messageOf(err);
    found.className = "msg err";
    found.textContent =
      message === "Reservation not found" ? "Nie znaleziono rezerwacji. Sprawdź kod i e-mail." : message;
  }
});

/* ---------- start ---------- */
initDates();
initHours().catch(() => {});
void initMenu();
void loadSlots();
