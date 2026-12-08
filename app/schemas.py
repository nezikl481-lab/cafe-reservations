from datetime import date, time
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.models import ReservationStatus


class MenuItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    description: str
    category: str
    price: float
    tags: list[str]
    allergens: list[str]
    image_url: str


class MenuItemAdminOut(MenuItemOut):
    available: bool


class MenuItemUpdate(BaseModel):
    """Staff can change the price or hide an item (e.g. 'sold out today')."""
    price: float | None = Field(default=None, gt=0, le=500)
    available: bool | None = None


class SlotsOut(BaseModel):
    day: date
    guests: int
    open: bool
    slots: list[str]   # "HH:MM"


class ReservationCreate(BaseModel):
    day: date
    start: time
    guests: int = Field(ge=1, le=8)
    name: str = Field(min_length=2, max_length=80)
    email: EmailStr
    phone: str | None = Field(default=None, max_length=30, pattern=r"^[0-9 +()-]*$")
    note: str | None = Field(default=None, max_length=300)
    # The guest must tick "I agree to the processing of my data". Literal[True] means
    # false or a missing value is a validation error (422), so no booking without consent.
    consent: Literal[True]


class ReservationOut(BaseModel):
    code: str
    day: date
    start: time
    end: time
    guests: int
    name: str
    table: str
    area: str
    status: ReservationStatus
    cancelled: bool


class ReservationAdminOut(ReservationOut):
    email: str
    phone: str | None
    note: str | None


class StatusUpdate(BaseModel):
    status: ReservationStatus


class DayStats(BaseModel):
    day: date
    reservations: int
    guests: int
    occupancy: float      # booked table-slots / all table-slots of the day, 0..1


class StatsOut(BaseModel):
    days: list[DayStats]
    popular_hours: dict[str, int]   # "HH:00" -> reservations starting in that hour
    no_show_rate: float             # no_show / (arrived + no_show)
