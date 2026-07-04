import time

import httpx

TIMEOUT = 10.0
USER_AGENT = "uptime-monitor/1.0 (+https://github.com)"


async def ping(url: str) -> dict:
    """Perform a single HTTP GET and return a normalized result dict.

    A monitor is considered "up" when it returns any HTTP status < 400.
    Timeouts and connection errors are reported as "down" with a reason.
    """
    start = time.perf_counter()
    try:
        async with httpx.AsyncClient(
            follow_redirects=True, timeout=TIMEOUT
        ) as client:
            resp = await client.get(url, headers={"User-Agent": USER_AGENT})
        elapsed_ms = round((time.perf_counter() - start) * 1000, 1)
        is_up = resp.status_code < 400
        return {
            "status_code": resp.status_code,
            "response_time_ms": elapsed_ms,
            "is_up": is_up,
            "error": None if is_up else f"HTTP {resp.status_code}",
        }
    except httpx.TimeoutException:
        return {
            "status_code": None,
            "response_time_ms": None,
            "is_up": False,
            "error": "Request timed out",
        }
    except httpx.RequestError as exc:
        return {
            "status_code": None,
            "response_time_ms": None,
            "is_up": False,
            "error": f"Connection failed ({type(exc).__name__})",
        }
