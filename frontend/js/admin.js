// Staff panel: day plan (timeline), statistics, menu prices and availability.
import { $, $$, esc, isoDate, messageOf } from "./dom.js";
const toMin = (hhmm) => {
    const [h = 0, m = 0] = hhmm.split(":").map(Number);
    return h * 60 + m;
};
// Record<ReservationStatus, ...>: the compiler checks that every status has a label
const STATUS = {
    confirmed: "Potwierdzona",
    arrived: "Gość przyszedł",
    no_show: "Nie przyszedł",
    cancelled: "Odwołana",
};
// the token lives only in this tab (sessionStorage) and is sent in the X-Admin-Token header
let token = (() => {
    try {
        return sessionStorage.getItem("cafe-admin") || "";
    }
    catch {
        return "";
    }
})();
async function api(path, options = {}) {
    const res = await fetch(path, {
        ...options,
        headers: { "X-Admin-Token": token, ...(options.body ? { "Content-Type": "application/json" } : {}) },
    });
    if (res.status === 401) {
        logout();
        throw new Error("Nieprawidłowy token");
    }
    const data = (await res.json().catch(() => null));
    if (!res.ok)
        throw new Error(data?.detail || `Błąd ${res.status}`);
    return data;
}
/* ---------- login ---------- */
$("#loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    token = $("#token").value.trim();
    try {
        await api("/api/admin/check");
        try {
            sessionStorage.setItem("cafe-admin", token);
        }
        catch {
            /* private mode */
        }
        showPanel();
    }
    catch (err) {
        const msg = $("#loginMsg");
        msg.className = "msg err";
        msg.textContent = messageOf(err);
    }
});
function logout() {
    token = "";
    try {
        sessionStorage.removeItem("cafe-admin");
    }
    catch {
        /* ignore */
    }
    $("#panel").hidden = true;
    $("#login").hidden = false;
}
$("#logout").addEventListener("click", logout);
function showPanel() {
    $("#login").hidden = true;
    $("#panel").hidden = false;
    void loadPlan();
}
const loaders = { plan: loadPlan, stats: loadStats, menu: loadMenu };
$(".admin-tabs").addEventListener("click", (e) => {
    const b = e.target.closest("[data-tab]");
    const tab = b?.dataset.tab;
    if (!b || !tab)
        return;
    $$(".admin-tabs [data-tab]").forEach((x) => x.setAttribute("aria-selected", String(x === b)));
    $$("[data-pane]").forEach((p) => (p.hidden = p.dataset.pane !== tab));
    void loaders[tab]();
});
/* ---------- day plan ---------- */
const dayInput = $("#planDay");
dayInput.value = isoDate(new Date());
dayInput.addEventListener("change", () => void loadPlan());
let hours = null;
let tables = null;
async function loadPlan() {
    hours ??= await api("/api/hours");
    tables ??= await api("/api/admin/tables");
    const day = dayInput.value;
    const rows = await api(`/api/admin/reservations?day=${day}`);
    const wd = (new Date(`${day}T12:00`).getDay() + 6) % 7;
    const h = hours[wd];
    if (!h)
        return;
    const open = toMin(h.open);
    const close = toMin(h.close);
    const span = close - open;
    const active = rows.filter((r) => r.status !== "cancelled");
    const guests = active.reduce((n, r) => n + r.guests, 0);
    $("#planSummary").textContent = `${active.length} rezerwacji · ${guests} gości · otwarte ${h.open}–${h.close}`;
    // timeline: each block's left/width = its start/length as a % of the opening hours
    const axis = [];
    for (let m = open; m <= close; m += 120)
        axis.push(`<span>${String(Math.floor(m / 60)).padStart(2, "0")}:00</span>`);
    const rowsHtml = tables
        .map((t) => {
        const blocks = rows
            .filter((r) => r.table === t.label)
            .map((r) => {
            const s = toMin(r.start.slice(0, 5));
            const e = toMin(r.end.slice(0, 5));
            return `<div class="tl-block ${r.status}" style="left:${((s - open) / span) * 100}%;width:${((e - s) / span) * 100}%" title="${esc(r.name)}, ${r.guests} os.">${r.start.slice(0, 5)} ${esc(r.name)}</div>`;
        })
            .join("");
        return `<div class="tl-row"><b>${esc(t.label)} <small class="muted">(${t.seats})</small></b><div class="tl-track" style="--slots:${span / 30}">${blocks}</div></div>`;
    })
        .join("");
    $("#timeline").innerHTML = `<div class="tl-axis"><span></span><div>${axis.join("")}</div></div>${rowsHtml}`;
    const options = (current) => Object.entries(STATUS)
        .map(([k, v]) => `<option value="${k}" ${k === current ? "selected" : ""}>${v}</option>`)
        .join("");
    $("#planList").innerHTML =
        rows
            .map((r) => `
    <div class="res ${r.status}">
      <span class="time">${r.start.slice(0, 5)}</span>
      <div><b>${esc(r.name)}</b> · ${r.guests} os. · ${esc(r.table)}
        <small>${esc(r.email)}${r.phone ? ` · ${esc(r.phone)}` : ""}${r.note ? ` · „${esc(r.note)}”` : ""} · kod ${esc(r.code)}</small></div>
      <select data-code="${esc(r.code)}" aria-label="Status">${options(r.status)}</select>
    </div>`)
            .join("") || `<p class="muted">Brak rezerwacji na ten dzień.</p>`;
}
$("#planList").addEventListener("change", async (e) => {
    const sel = e.target.closest("select[data-code]");
    if (!sel)
        return;
    await api(`/api/admin/reservations/${sel.dataset.code}`, {
        method: "PATCH",
        body: JSON.stringify({ status: sel.value }),
    });
    void loadPlan();
});
/* ---------- stats ---------- */
async function loadStats() {
    const s = await api("/api/admin/stats?days=14");
    const total = s.days.reduce((n, d) => n + d.reservations, 0);
    const guests = s.days.reduce((n, d) => n + d.guests, 0);
    const avg = s.days.length ? s.days.reduce((n, d) => n + d.occupancy, 0) / s.days.length : 0;
    const kpis = [
        ["Rezerwacje (14 dni)", total],
        ["Goście", guests],
        ["Średnie obłożenie", `${Math.round(avg * 100)}%`],
        ["Nieobecności", `${Math.round(s.no_show_rate * 100)}%`],
    ];
    $("#kpis").innerHTML = kpis.map(([l, v]) => `<div class="kpi"><b>${v}</b><span>${l}</span></div>`).join("");
    $("#bars").innerHTML = s.days
        .map((d) => {
        const label = new Date(`${d.day}T12:00`).toLocaleDateString("pl-PL", { day: "numeric", month: "numeric" });
        return `<div class="b" style="height:${Math.max(d.occupancy * 100, 1)}%" title="${d.reservations} rezerwacji"><em>${Math.round(d.occupancy * 100)}%</em><span>${label}</span></div>`;
    })
        .join("");
    const max = Math.max(1, ...Object.values(s.popular_hours));
    $("#hoursChart").innerHTML =
        Object.entries(s.popular_hours)
            .map(([h, n]) => `<div class="b" style="height:${(n / max) * 100}%"><em>${n}</em><span>${h}</span></div>`)
            .join("") || `<p class="muted">Brak danych.</p>`;
}
$("#anonBtn").addEventListener("click", async () => {
    const r = await api("/api/admin/privacy/anonymize", { method: "POST" });
    $("#anonMsg").textContent = `Zanonimizowano: ${r.anonymized}`;
});
/* ---------- menu ---------- */
async function loadMenu() {
    const items = await api("/api/admin/menu");
    $("#menuAdmin").innerHTML = items
        .map((i) => `
    <div class="m-row ${i.available ? "" : "off"}" data-id="${i.id}">
      <img src="${esc(i.image_url)}" alt="">
      <div><b>${esc(i.name)}</b><small class="muted"> · ${esc(i.category)}</small>
        <div class="ctl">
          <input type="number" min="1" step="0.5" value="${i.price}" aria-label="Cena"> zł
          <label><input type="checkbox" ${i.available ? "checked" : ""}> dostępne</label>
        </div>
      </div>
    </div>`)
        .join("");
}
$("#menuAdmin").addEventListener("change", async (e) => {
    const input = e.target;
    const row = input.closest(".m-row");
    if (!row)
        return;
    const body = input.type === "checkbox" ? { available: input.checked } : { price: Number(input.value) };
    await api(`/api/admin/menu/${row.dataset.id}`, { method: "PATCH", body: JSON.stringify(body) });
    row.classList.toggle("off", input.type === "checkbox" && !input.checked);
});
if (token)
    api("/api/admin/check")
        .then(showPanel)
        .catch(() => { });
