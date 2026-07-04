import os
from contextlib import asynccontextmanager

from apscheduler.schedulers.asyncio import AsyncIOScheduler
from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .checker import ping
from .database import Base, engine, get_session
from .models import HealthCheck, Monitor
from .schemas import CheckOut, MonitorCreate, MonitorOut
from .scheduler import run_checks

CHECK_INTERVAL_SECONDS = int(os.getenv("CHECK_INTERVAL_SECONDS", "60"))
RECENT_CHECKS_LIMIT = 20

scheduler = AsyncIOScheduler()


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Create tables on first boot (fine for an MVP; swap for migrations later).
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    scheduler.add_job(
        run_checks,
        "interval",
        seconds=CHECK_INTERVAL_SECONDS,
        id="health_checks",
        max_instances=1,
        coalesce=True,
    )
    scheduler.start()
    # One pass immediately so the dashboard isn't empty on first load.
    await run_checks()
    yield
    scheduler.shutdown(wait=False)


app = FastAPI(title="Uptime Monitor API", version="1.0.0", lifespan=lifespan)

# Same-origin in Docker (nginx proxies /api), but open CORS keeps local dev simple.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


async def build_monitor_out(
    session: AsyncSession, monitor: Monitor
) -> MonitorOut:
    """Attach the latest and recent checks to a monitor for the API response."""
    rows = (
        await session.execute(
            select(HealthCheck)
            .where(HealthCheck.monitor_id == monitor.id)
            .order_by(HealthCheck.checked_at.desc())
            .limit(RECENT_CHECKS_LIMIT)
        )
    ).scalars().all()

    out = MonitorOut.model_validate(monitor)
    out.latest_check = CheckOut.model_validate(rows[0]) if rows else None
    # Oldest -> newest so the UI can render a left-to-right timeline.
    out.recent_checks = [CheckOut.model_validate(r) for r in reversed(rows)]
    return out


@app.get("/api/health")
async def health():
    return {"status": "ok"}


@app.get("/api/monitors", response_model=list[MonitorOut])
async def list_monitors(session: AsyncSession = Depends(get_session)):
    monitors = (
        await session.execute(select(Monitor).order_by(Monitor.created_at))
    ).scalars().all()
    return [await build_monitor_out(session, m) for m in monitors]


@app.post("/api/monitors", response_model=MonitorOut, status_code=201)
async def create_monitor(
    payload: MonitorCreate, session: AsyncSession = Depends(get_session)
):
    monitor = Monitor(name=payload.name, url=payload.url)
    session.add(monitor)
    await session.commit()
    await session.refresh(monitor)

    # Kick off an immediate first check so the new card shows a status right away.
    result = await ping(monitor.url)
    session.add(HealthCheck(monitor_id=monitor.id, **result))
    await session.commit()

    return await build_monitor_out(session, monitor)


@app.get("/api/monitors/{monitor_id}", response_model=MonitorOut)
async def get_monitor(
    monitor_id: int, session: AsyncSession = Depends(get_session)
):
    monitor = await session.get(Monitor, monitor_id)
    if not monitor:
        raise HTTPException(status_code=404, detail="Monitor not found")
    return await build_monitor_out(session, monitor)


@app.post("/api/monitors/{monitor_id}/check", response_model=MonitorOut)
async def check_now(
    monitor_id: int, session: AsyncSession = Depends(get_session)
):
    monitor = await session.get(Monitor, monitor_id)
    if not monitor:
        raise HTTPException(status_code=404, detail="Monitor not found")

    result = await ping(monitor.url)
    session.add(HealthCheck(monitor_id=monitor.id, **result))
    await session.commit()
    return await build_monitor_out(session, monitor)


@app.delete("/api/monitors/{monitor_id}", status_code=204)
async def delete_monitor(
    monitor_id: int, session: AsyncSession = Depends(get_session)
):
    monitor = await session.get(Monitor, monitor_id)
    if not monitor:
        raise HTTPException(status_code=404, detail="Monitor not found")
    await session.delete(monitor)
    await session.commit()
