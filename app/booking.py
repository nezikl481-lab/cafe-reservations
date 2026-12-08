"""Table reservation rules.

- Opening hours depend on the weekday.
- A visit lasts 90 minutes, slots start every 30 minutes.
- The last slot must end before closing time.
- The guest gets the SMALLEST free table that fits the group, so big
  tables stay free for big groups.
"""

from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from sqlmodel import Session, select

from app.models import CafeTable, Reservation, ReservationStatus

# Servers usually run in UTC. The café is in Wrocław, so "now" must be Polish time.
TZ = ZoneInfo("Europe/Warsaw")


def now_local() -> datetime:
    return datetime.now(TZ).replace(tzinfo=None)


VISIT = timedelta(minutes=90)
STEP = timedelta(minutes=30)
MAX_DAYS_AHEAD = 60

# weekday(): Monday = 0 ... Sunday = 6
OPENING_HOURS = {
    0: (time(8, 0), time(20, 0)),
    1: (time(8, 0), time(20, 0)),
    2: (time(8, 0), time(20, 0)),
    3: (time(8, 0), time(20, 0)),
    4: (time(8, 0), time(22, 0)),
    5: (time(9, 0), time(22, 0)),
    6: (time(9, 0), time(18, 0)),
}


def add(t: time, delta: timedelta) -> time:
    return (datetime.combine(date.min, t) + delta).time()


def slots_for(day: date) -> list[time]:
    """All start times for a day, e.g. 08:00, 08:30 ... 18:30."""
    opening, closing = OPENING_HOURS[day.weekday()]
    result, current = [], opening
    while datetime.combine(day, current) + VISIT <= datetime.combine(day, closing):
        result.append(current)
        current = add(current, STEP)
    return result


def overlaps(a_start: time, a_end: time, b_start: time, b_end: time) -> bool:
    return a_start < b_end and b_start < a_end


def busy_table_ids(session: Session, day: date, start: time, end: time) -> set[int]:
    reservations = session.exec(
        select(Reservation).where(Reservation.day == day, Reservation.status != ReservationStatus.cancelled)
    ).all()
    return {r.table_id for r in reservations if overlaps(start, end, r.start, r.end)}


def find_table(session: Session, day: date, start: time, guests: int) -> CafeTable | None:
    end = add(start, VISIT)
    busy = busy_table_ids(session, day, start, end)
    tables = session.exec(
        select(CafeTable).where(CafeTable.seats >= guests).order_by(CafeTable.seats, CafeTable.id)
    ).all()
    return next((t for t in tables if t.id not in busy), None)


def free_slots(session: Session, day: date, guests: int, now: datetime | None = None) -> list[time]:
    now = now or now_local()
    result = []
    for start in slots_for(day):
        if datetime.combine(day, start) <= now:
            continue  # no bookings in the past
        if find_table(session, day, start, guests):
            result.append(start)
    return result
