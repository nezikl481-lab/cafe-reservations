from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlmodel import Session, col, or_, select

from app.database import get_session
from app.models import MenuItem
from app.schemas import MenuItemOut

router = APIRouter(prefix="/api/menu", tags=["menu"])


@router.get("", response_model=list[MenuItemOut])
def get_menu(
    session: Annotated[Session, Depends(get_session)],
    category: str | None = None,
    tag: str | None = None,
    q: Annotated[str | None, Query(max_length=50)] = None,
    max_price: Annotated[float | None, Query(gt=0)] = None,
):
    query = select(MenuItem).where(MenuItem.available == True).order_by(MenuItem.id)  # noqa: E712
    if category:
        query = query.where(MenuItem.category == category)
    if max_price:
        query = query.where(MenuItem.price <= max_price)
    if q:
        pattern = f"%{q}%"
        query = query.where(or_(col(MenuItem.name).ilike(pattern), col(MenuItem.description).ilike(pattern)))
    items = session.exec(query).all()
    if tag:
        # tags are a JSON list, filtering in Python keeps it simple and works on any database
        items = [i for i in items if tag in i.tags]
    return items


@router.get("/categories", response_model=list[str])
def categories(session: Annotated[Session, Depends(get_session)]):
    rows = session.exec(select(MenuItem.category).distinct().order_by(MenuItem.category)).all()
    return list(rows)
