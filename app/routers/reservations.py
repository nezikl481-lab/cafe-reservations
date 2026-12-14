import secrets
from datetime import date, datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlmodel import Session, select

from app import booking, privacy
from app.database import get_session
from app.models import CafeTable, Reservation, ReservationStatus
from app.schemas import ReservationCreate, ReservationOut, SlotsOut

router = APIRouter(prefix="/api", tags=["reservations"])
SessionDep = Annotated[Session, Depends(get_session)]


def to_out(r: Reservation, table: CafeTable) -> ReservationOut:
    return ReservationOut(
        code=r.code,
        day=r.day,
        start=r.start,
        end=r.end,
        guests=r.guests,
        name=r.name,
        table=table.label,
        area=table.area,
        status=r.status,
        cancelled=r.cancelled,
    )


def check_day(day: date) -> None:
    today = booking.now_local().date()
    if day < today:
        raise HTTPException(422, "Date is in the past")
    if day > today + timedelta(days=booking.MAX_DAYS_AHEAD):
        raise HTTPException(422, f"Reservations are possible up to {booking.MAX_DAYS_AHEAD} days ahead")


def new_code(session: Session) -> str:
    while True:
        code = secrets.token_hex(3).upper()  # e.g. "4F9A1C"
        if not session.exec(select(Reservation).where(Reservation.code == code)).first():
            return code


@router.get("/hours")
def opening_hours():
    """Opening hours, Monday = 0. The website uses them for the 'open now' badge."""
    return [
        {"weekday": d, "open": o.strftime("%H:%M"), "close": c.strftime("%H:%M")}
        for d, (o, c) in booking.OPENING_HOURS.items()
    ]


@router.get("/slots", response_model=SlotsOut)
def get_slots(session: SessionDep, day: date, guests: Annotated[int, Query(ge=1, le=8)] = 2):
    check_day(day)
    slots = booking.free_slots(session, day, guests)
    return SlotsOut(
        day=day, guests=guests, open=bool(booking.slots_for(day)), slots=[s.strftime("%H:%M") for s in slots]
    )


@router.post("/reservations", response_model=ReservationOut, status_code=status.HTTP_201_CREATED)
def create_reservation(data: ReservationCreate, session: SessionDep, request: Request):
    privacy.booking_limiter.check(request)
    check_day(data.day)
    start = data.start.replace(second=0, microsecond=0)
    if start not in booking.slots_for(data.day):
        raise HTTPException(422, "This time is outside opening hours or not on a 30-minute slot")
    if datetime.combine(data.day, start) <= booking.now_local():
        raise HTTPException(422, "This time has already passed")

    table = booking.find_table(session, data.day, start, data.guests)
    if table is None:
        # 409 Conflict: the request is valid, but someone booked the last table first
        raise HTTPException(409, "No free table for this time. Please choose another slot.")

    r = Reservation(
        code=new_code(session),
        table_id=table.id,
        day=data.day,
        start=start,
        end=booking.add(start, booking.VISIT),
        guests=data.guests,
        name=data.name,
        email=data.email,
        phone=data.phone,
        note=data.note,
    )
    session.add(r)
    session.commit()
    session.refresh(r)
    return to_out(r, table)


def get_by_code(session: Session, code: str, email: str) -> Reservation:
    """Code + e-mail together work like a simple password for the guest."""
    r = session.exec(select(Reservation).where(Reservation.code == code.upper())).first()
    if r is None or r.anonymized or r.email.lower() != email.lower():
        raise HTTPException(404, "Reservation not found")
    return r


@router.get("/reservations/{code}", response_model=ReservationOut)
def find_reservation(code: str, email: str, session: SessionDep, request: Request):
    privacy.lookup_limiter.check(request)
    r = get_by_code(session, code, email)
    return to_out(r, session.get(CafeTable, r.table_id))


@router.post("/reservations/{code}/cancel", response_model=ReservationOut)
def cancel_reservation(code: str, email: str, session: SessionDep, request: Request):
    privacy.lookup_limiter.check(request)
    r = get_by_code(session, code, email)
    r.status = ReservationStatus.cancelled
    session.add(r)
    session.commit()
    return to_out(r, session.get(CafeTable, r.table_id))


@router.delete("/reservations/{code}", status_code=status.HTTP_204_NO_CONTENT)
def delete_my_data(code: str, email: str, session: SessionDep, request: Request):
    """Right to erasure: the guest removes the reservation and all their data."""
    privacy.lookup_limiter.check(request)
    session.delete(get_by_code(session, code, email))
    session.commit()
