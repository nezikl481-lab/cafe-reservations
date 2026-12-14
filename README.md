# Ziarno na Moście – café website with table reservations

[![CI](https://github.com/nezikl481-lab/cafe-reservations/actions/workflows/ci.yml/badge.svg)](https://github.com/nezikl481-lab/cafe-reservations/actions/workflows/ci.yml)

**Live:** https://ziarno-na-moscie.onrender.com

_Free hosting on Render: after a pause the first request can take ~30 seconds while the server wakes up._

Full-stack website for a **fictional** specialty café in Wrocław: an interactive menu and **online table booking**.

**Frontend:** HTML, CSS, **TypeScript** (strict mode, no framework) · **Backend:** Python, FastAPI, SQLModel, SQLite

## Features

- **Menu from the API**: category tabs, search with debounce, diet filters (vegan, gluten-free, new), allergens on every item
- **Table reservation**
  - free time slots for the chosen day and number of guests
  - opening hours depend on the weekday; a visit lasts 90 minutes; slots every 30 minutes
  - the guest gets the **smallest free table** that fits the group
  - if two people book the last table at the same time, the second one gets `409 Conflict` and a fresh list of slots
- **Manage a reservation** with a 6-character code + e-mail: check or cancel
- **"Open now" badge** and opening hours table, calculated from the API
- **Photos** for every menu item, a full-screen hero and a gallery (free photos from Pexels)
- **Staff panel** (`/admin.html`, token in `X-Admin-Token`):
  - day plan as a **timeline** per table, guest status: confirmed / arrived / no-show / cancelled
  - **statistics**: occupancy for the next 14 days, most popular hours, no-show rate
  - **menu management**: change prices, hide sold-out items
- **Privacy (GDPR / RODO)**:
  - a booking needs **consent** (`consent: true`, otherwise `422`), with a privacy policy page
  - **storage limitation**: personal data is anonymized 30 days after the visit (on every start and from the staff panel)
  - **right to erasure**: the guest deletes the reservation and all data with code + e-mail
  - **rate limits**: 5 bookings per 10 minutes and 20 code lookups per minute per IP (`429`)
  - security headers (`X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`)
- Responsive layout, mobile menu, accessible forms (labels, `aria-*`, keyboard focus)
- 18 automated tests (pytest)

## API

| Method | Path | Description |
|---|---|---|
| GET | `/api/menu?category=&tag=&q=&max_price=` | menu items |
| GET | `/api/menu/categories` | list of categories |
| GET | `/api/hours` | opening hours |
| GET | `/api/slots?day=2026-12-12&guests=4` | free start times |
| POST | `/api/reservations` | book a table |
| GET | `/api/reservations/{code}?email=` | find a reservation |
| POST | `/api/reservations/{code}/cancel?email=` | cancel |
| DELETE | `/api/reservations/{code}?email=` | delete my reservation and data |
| GET | `/api/admin/reservations?day=` | 🔒 reservations for a day |
| PATCH | `/api/admin/reservations/{code}` | 🔒 set status (arrived, no_show…) |
| GET | `/api/admin/stats?days=14` | 🔒 occupancy, popular hours, no-shows |
| GET / PATCH | `/api/admin/menu`, `/api/admin/menu/{id}` | 🔒 all items / change price or availability |
| POST | `/api/admin/privacy/anonymize` | 🔒 run the 30-day clean-up now |

Interactive docs: `/docs`.

## How a free table is found

```
for a start time S (visit = 90 min, end E = S + 90 min):
  busy   = tables that have a reservation where  res.start < E  and  S < res.end
  tables = all tables with seats >= guests, sorted from the smallest
  result = first table that is not busy
```

A time slot is shown only when such a table exists. Server time is converted to the `Europe/Warsaw` zone, because hosting servers usually run in UTC.

## Project structure

```
app/
  main.py            app, startup, serves the frontend
  database.py        DB engine and session
  models.py          tables: MenuItem, CafeTable, Reservation
  schemas.py         request / response models with validation
  booking.py         opening hours, slots, table assignment
  seed.py            menu and tables
  routers/menu.py
  routers/reservations.py
frontend/
  index.html  css/style.css  js/app.js
tests/
```

## TypeScript

The browser code is written in **TypeScript** (`ts/`) and compiled to plain ES modules in `frontend/js/`:

```
ts/types.ts   shapes of the API responses (MenuItem, Reservation, Stats...)
ts/dom.ts     typed helpers: $(), esc(), isoDate(), error messages
ts/app.ts     guest page: menu, booking, find / cancel / delete
ts/admin.ts   staff panel: day plan, statistics, menu
```

- `strict` + `noUncheckedIndexedAccess`: no implicit `any`, every possibly-missing value is checked
- `api<T>()` is generic: `api<Reservation>(...)` returns a typed reservation, so a typo in a field name is a compile error
- the compiled JS is committed, because the Python hosting has no Node.js; CI fails if it is out of date

```bash
npm install
npm run build      # ts/ -> frontend/js/
npm run watch      # rebuild on every save
npm run typecheck  # only check types
```

## Run locally

```bash
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload
```

Open http://localhost:8000. Tests: `pytest`.

## Run with Docker

```bash
docker build -t cafe-reservations .
docker run -p 8000:8000 cafe-reservations
```

Open http://localhost:8000.

## Code quality

Every push runs **GitHub Actions** (`.github/workflows/ci.yml`):

1. `ruff check .` – linter (unused imports, common bugs, import order)
2. `ruff format --check .` – the code has one consistent style
3. `pytest` – all automated tests
4. `docker build` – the Docker image still builds

Run the same checks locally:

```bash
pip install ruff
ruff check . && ruff format --check . && pytest
```

## Deploy

`render.yaml` is ready for [Render](https://render.com) (free plan). The SQLite file is temporary there; set `DATABASE_URL` to PostgreSQL to keep the data.

---

The café, its name and menu are made up for this project. Author: **Oleksandr Andreichenko** · [GitHub](https://github.com/nezikl481-lab)
