"""Privacy and abuse protection.

- Personal data is kept only as long as it is needed: 30 days after the visit
  the guest's name, e-mail, phone and note are removed (the booking itself stays
  for statistics). This is the "storage limitation" rule of GDPR / RODO.
- A guest can delete their reservation completely (right to erasure).
- Simple rate limits stop bots from booking every table or guessing codes.
"""

import time as _time
from collections import defaultdict, deque
from datetime import timedelta

from fastapi import HTTPException, Request
from sqlmodel import Session, select

from app import booking
from app.models import Reservation

KEEP_PERSONAL_DATA_DAYS = 30


def anonymize_old_reservations(session: Session) -> int:
    """Remove personal data from reservations older than KEEP_PERSONAL_DATA_DAYS. Returns how many."""
    limit = booking.now_local().date() - timedelta(days=KEEP_PERSONAL_DATA_DAYS)
    old = session.exec(
        select(Reservation).where(Reservation.day < limit, Reservation.anonymized == False)  # noqa: E712
    ).all()
    for r in old:
        r.name = "—"
        r.email = "anonymized@invalid"
        r.phone = None
        r.note = None
        r.anonymized = True
        session.add(r)
    session.commit()
    return len(old)


class RateLimiter:
    """Allows `limit` requests per `window` seconds for each client IP (kept in memory).

    Sliding window: we remember the time of each request and drop the old ones.
    Fine for one server; with many servers you would keep this in Redis.
    """

    def __init__(self, limit: int, window: float):
        self.limit, self.window = limit, window
        self.hits: dict[str, deque] = defaultdict(deque)

    def check(self, request: Request) -> None:
        ip = request.client.host if request.client else "unknown"
        now = _time.monotonic()
        q = self.hits[ip]
        while q and now - q[0] > self.window:
            q.popleft()
        if len(q) >= self.limit:
            raise HTTPException(429, "Too many requests. Please try again in a few minutes.")
        q.append(now)


booking_limiter = RateLimiter(limit=5, window=600)     # 5 new bookings per 10 minutes
lookup_limiter = RateLimiter(limit=20, window=60)      # 20 code lookups per minute
