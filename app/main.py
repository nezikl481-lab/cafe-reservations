from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.staticfiles import StaticFiles
from sqlmodel import Session

from app.database import create_tables, engine
from app.privacy import anonymize_old_reservations
from app.routers import admin, menu, reservations
from app.seed import seed

FRONTEND = Path(__file__).resolve().parent.parent / "frontend"


@asynccontextmanager
async def lifespan(app: FastAPI):
    create_tables()
    with Session(engine) as session:
        seed(session)
        anonymize_old_reservations(session)   # privacy clean-up on every start
    yield


app = FastAPI(
    title="Ziarno na Moście – café API",
    description="Menu, table reservations and a staff panel for a (fictional) café in Wrocław.",
    version="2.0.0",
    lifespan=lifespan,
)


@app.middleware("http")
async def security_headers(request: Request, call_next):
    """Basic security headers for every response."""
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"        # browser must trust the Content-Type
    response.headers["X-Frame-Options"] = "DENY"                  # nobody can put the site in an iframe
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    return response


app.include_router(menu.router)
app.include_router(reservations.router)
app.include_router(admin.router)

# The website is served by the same app, so there is no CORS to configure.
# This line must be last: "/" would otherwise catch the /api routes.
app.mount("/", StaticFiles(directory=FRONTEND, html=True), name="frontend")
