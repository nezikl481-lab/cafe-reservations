from datetime import date, time

from pydantic import BaseModel, ConfigDict, EmailStr, Field


class MenuItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    description: str
    category: str
    price: float
    tags: list[str]
    allergens: list[str]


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


class ReservationOut(BaseModel):
    code: str
    day: date
    start: time
    end: time
    guests: int
    name: str
    table: str
    area: str
    cancelled: bool
