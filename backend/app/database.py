import os

from sqlalchemy.ext.asyncio import (
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import DeclarativeBase

# The asyncpg driver is used for non-blocking Postgres access.
DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql+asyncpg://uptime:uptime@localhost:5432/uptime",
)

engine = create_async_engine(DATABASE_URL, echo=False, pool_pre_ping=True)
SessionLocal = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


async def get_session():
    """FastAPI dependency that yields a scoped async session."""
    async with SessionLocal() as session:
        yield session
