from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from sqlmodel import Session

from app.database import create_tables, engine
from app.routers import menu, reservations
from app.seed import seed

FRONTEND = Path(__file__).resolve().parent.parent / "frontend"


@asynccontextmanager
async def lifespan(app: FastAPI):
    create_tables()
    with Session(engine) as session:
        seed(session)
    yield


app = FastAPI(
    title="Ziarno na Moście – café API",
    description="Menu and table reservations for a (fictional) café in Wrocław.",
    version="1.0.0",
    lifespan=lifespan,
)

app.include_router(menu.router)
app.include_router(reservations.router)

# The website is served by the same app, so there is no CORS to configure.
# This line must be last: "/" would otherwise catch the /api routes.
app.mount("/", StaticFiles(directory=FRONTEND, html=True), name="frontend")
