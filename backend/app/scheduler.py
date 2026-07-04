import asyncio

from sqlalchemy import select

from .checker import ping
from .database import SessionLocal
from .models import HealthCheck, Monitor


async def run_checks() -> int:
    """Ping every registered monitor concurrently and persist the results.

    Returns the number of monitors checked. Safe to call with an empty table.
    """
    async with SessionLocal() as session:
        monitors = (await session.execute(select(Monitor))).scalars().all()
        if not monitors:
            return 0

        results = await asyncio.gather(*(ping(m.url) for m in monitors))
        for monitor, result in zip(monitors, results):
            session.add(HealthCheck(monitor_id=monitor.id, **result))
        await session.commit()
        return len(monitors)
