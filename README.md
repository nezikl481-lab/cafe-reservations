# Ziarno na Moście – café website with table reservations

**Live:** https://ziarno-na-moscie.onrender.com

_Free hosting on Render: after a pause the first request can take ~30 seconds while the server wakes up._

Full-stack website for a **fictional** specialty café in Wrocław: an interactive menu and **online table booking**.

**Frontend:** HTML, CSS, vanilla JavaScript · **Backend:** Python, FastAPI, SQLModel, SQLite

## Features

- **Menu from the API**: category tabs, search with debounce, diet filters (vegan, gluten-free, new), allergens on every item
- **Table reservation**
  - free time slots for the chosen day and number of guests
  - opening hours depend on the weekday; a visit lasts 90 minutes; slots every 30 minutes
  - the guest gets the **smallest free table** that fits the group
  - if two people book the last table at the same time, the second one gets `409 Conflict` and a fresh list of slots
- **Manage a reservation** with a 6-character code + e-mail: check or cancel
- **"Open now" badge** and opening hours table, calculated from the API
- Staff endpoint with today's reservations (token in `X-Admin-Token`)
- Responsive layout, mobile menu, accessible forms (labels, `aria-*`, keyboard focus)
- 11 automated tests (pytest)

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
| GET | `/api/admin/reservations?day=` | 🔒 reservations for a day |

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

## Run locally

```bash
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload
```

Open http://localhost:8000. Tests: `pytest`.

## Deploy

`render.yaml` is ready for [Render](https://render.com) (free plan). The SQLite file is temporary there; set `DATABASE_URL` to PostgreSQL to keep the data.

---

The café, its name and menu are made up for this project. Author: **Oleksandr Andreichenko** · [GitHub](https://github.com/nezikl481-lab)
