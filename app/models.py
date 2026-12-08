from datetime import date, datetime, time, timezone
from enum import Enum

from sqlalchemy import JSON, Column
from sqlmodel import Field, SQLModel


class ReservationStatus(str, Enum):
    confirmed = "confirmed"   # booked, guest not here yet
    arrived = "arrived"       # staff marked the guest as present
    no_show = "no_show"       # guest did not come
    cancelled = "cancelled"   # cancelled by the guest or by staff


class MenuItem(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    name: str
    description: str
    category: str = Field(index=True)       # kawa, herbata, śniadania, ciasta, lunch
    price: float
    tags: list[str] = Field(default_factory=list, sa_column=Column(JSON))       # vegan, bez glutenu, nowość
    allergens: list[str] = Field(default_factory=list, sa_column=Column(JSON))
    image_url: str = ""
    available: bool = True


class CafeTable(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    label: str                               # "Okno 1", "Sala 2"...
    seats: int
    area: str                                # przy oknie / sala / ogródek


class Reservation(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    code: str = Field(index=True, unique=True)   # short code the guest uses to find / cancel
    table_id: int = Field(foreign_key="cafetable.id", index=True)
    day: date = Field(index=True)
    start: time
    end: time
    guests: int
    name: str
    email: str
    phone: str | None = None
    note: str | None = None
    status: ReservationStatus = Field(default=ReservationStatus.confirmed, index=True)
    anonymized: bool = False                 # personal data removed after the visit (privacy)
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

    @property
    def cancelled(self) -> bool:
        return self.status == ReservationStatus.cancelled
