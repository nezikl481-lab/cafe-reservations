from datetime import date, datetime, time, timezone

from sqlalchemy import JSON, Column
from sqlmodel import Field, SQLModel


class MenuItem(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    name: str
    description: str
    category: str = Field(index=True)       # coffee, tea, breakfast, cakes, lunch, cold
    price: float
    tags: list[str] = Field(default_factory=list, sa_column=Column(JSON))       # vegan, gluten_free, new
    allergens: list[str] = Field(default_factory=list, sa_column=Column(JSON))
    available: bool = True


class CafeTable(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    label: str                               # "T1", "Window 2"...
    seats: int
    area: str                                # inside / window / garden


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
    cancelled: bool = False
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
