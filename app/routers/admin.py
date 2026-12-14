"""Staff endpoints: day plan, guest status, menu management and statistics.
Every request needs the header  X-Admin-Token: <token>."""

import secrets
from collections import Counter
from datetime import date, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException, Query
from sqlmodel import Session, select

from app import booking, privacy
from app.database import ADMIN_TOKEN, get_session
from app.models import CafeTable, MenuItem, Reservation, ReservationStatus
from app.schemas import (
    DayStats,
    MenuItemAdminOut,
    MenuItemUpdate,
    ReservationAdminOut,
    StatsOut,
    StatusUpdate,
)


def require_staff(x_admin_token: Annotated[str | None, Header()] = None) -> None:
    # compare_digest takes the same time for any input, so the token can't be guessed by timing
    if not x_admin_token or not secrets.compare_digest(x_admin_token, ADMIN_TOKEN):
        raise HTTPException(401, "Invalid token")


router = APIRouter(prefix="/api/admin", tags=["admin"], dependencies=[Depends(require_staff)])
SessionDep = Annotated[Session, Depends(get_session)]


def admin_out(r: Reservation, t: CafeTable) -> ReservationAdminOut:
    return ReservationAdminOut(
        code=r.code,
        day=r.day,
        start=r.start,
        end=r.end,
        guests=r.guests,
        name=r.name,
        table=t.label,
        area=t.area,
        status=r.status,
        cancelled=r.cancelled,
        email=r.email,
        phone=r.phone,
        note=r.note,
    )


@router.get("/check")
def check_token():
    """Used by the admin page to test the token before showing data."""
    return {"ok": True}


@router.get("/tables")
def tables(session: SessionDep):
    return [
        {"label": t.label, "seats": t.seats, "area": t.area}
        for t in session.exec(select(CafeTable).order_by(CafeTable.seats, CafeTable.id)).all()
    ]


@router.get("/reservations", response_model=list[ReservationAdminOut])
def day_plan(day: date, session: SessionDep):
    rows = session.exec(
        select(Reservation, CafeTable).join(CafeTable).where(Reservation.day == day).order_by(Reservation.start)
    ).all()
    return [admin_out(r, t) for r, t in rows]


@router.patch("/reservations/{code}", response_model=ReservationAdminOut)
def set_status(code: str, data: StatusUpdate, session: SessionDep):
    r = session.exec(select(Reservation).where(Reservation.code == code.upper())).first()
    if r is None:
        raise HTTPException(404, "Reservation not found")
    r.status = data.status
    session.add(r)
    session.commit()
    return admin_out(r, session.get(CafeTable, r.table_id))


@router.get("/menu", response_model=list[MenuItemAdminOut])
def all_menu(session: SessionDep):
    return session.exec(select(MenuItem).order_by(MenuItem.id)).all()


@router.patch("/menu/{item_id}", response_model=MenuItemAdminOut)
def update_menu_item(item_id: int, data: MenuItemUpdate, session: SessionDep):
    item = session.get(MenuItem, item_id)
    if item is None:
        raise HTTPException(404, "Menu item not found")
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(item, field, value)
    session.add(item)
    session.commit()
    session.refresh(item)
    return item


@router.get("/stats", response_model=StatsOut)
def stats(session: SessionDep, days: Annotated[int, Query(ge=1, le=31)] = 7):
    """Next `days` days: bookings, guests and how full the café is."""
    today = booking.now_local().date()
    tables = len(session.exec(select(CafeTable)).all())
    result = []
    for i in range(days):
        d = today + timedelta(days=i)
        rows = session.exec(
            select(Reservation).where(Reservation.day == d, Reservation.status != ReservationStatus.cancelled)
        ).all()
        # each visit takes 3 half-hour steps (90 min) of one table
        capacity = tables * len(booking.slots_for(d)) or 1
        used = len(rows) * (booking.VISIT // booking.STEP)
        result.append(
            DayStats(
                day=d,
                reservations=len(rows),
                guests=sum(r.guests for r in rows),
                occupancy=round(min(used / capacity, 1.0), 3),
            )
        )

    all_rows = session.exec(select(Reservation).where(Reservation.status != ReservationStatus.cancelled)).all()
    hours = Counter(f"{r.start.hour:02d}:00" for r in all_rows)
    arrived = sum(r.status == ReservationStatus.arrived for r in all_rows)
    no_show = sum(r.status == ReservationStatus.no_show for r in all_rows)
    return StatsOut(
        days=result,
        popular_hours=dict(sorted(hours.items())),
        no_show_rate=round(no_show / (arrived + no_show), 3) if arrived + no_show else 0.0,
    )


@router.post("/privacy/anonymize")
def run_anonymize(session: SessionDep):
    """Runs the 30-day clean-up now (it also runs every time the server starts)."""
    return {"anonymized": privacy.anonymize_old_reservations(session)}
