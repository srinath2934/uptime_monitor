# AI Collaboration Log

A short peek behind the curtain of how this uptime monitor was built with AI.
My background leans backend/infra, so the frontend and the containerization glue
were the parts I deliberately leaned on the assistant for.

## The AI tech stack

- **Claude (Opus), via the Claude app** — primary pair-programmer for
  architecture, backend, the React frontend, and the Docker/compose wiring. The
  same environment ran code in a sandbox, so the FastAPI app was import-checked,
  the ping logic was exercised against a real reachable host and a bogus one, and
  the React app was run through a production `vite build` before anything was
  committed. That test-as-you-go loop caught issues earlier than eyeballing would
  have.

No other assistants were used for the shipped code.

## The prompts that shipped it

I kept the prompting deliberately lightweight and let the assistant drive, then
steered on the decisions that mattered.

**1 — Framing the task** (pasted the assignment PDF):

> "What is the task."

This produced a clean breakdown of the four core components and the three
submission deliverables, which became my checklist.

**2 — Choosing the stack** (this is where I made it commit to choices rather than
list options):

> "What tech stacks would be best suited for this?"

The reasoning that came back — FastAPI + httpx + APScheduler for the backend,
Postgres in its own container to make the multi-container orchestration real,
React + Vite for the frontend because the *point* of the exercise was to stretch
onto the frontend — matched the "execution velocity over over-engineering"
framing in the brief, so I took it.

**3 — Generating the whole thing:**

> "Ok create it"

From that, the assistant scaffolded the full tree: the FastAPI app split into
`database / models / schemas / checker / scheduler / main`, the React dashboard
(polling client, add-form, status cards, and a recent-checks latency strip), the
two Dockerfiles, the nginx reverse-proxy config, `docker-compose.yml`, and the
docs — validating the backend import graph, the ping logic, and the frontend
build along the way.

## The course corrections

The interesting part of the assignment. Two real ones:

### 1. Blocking I/O hidden inside an async app

The classic AI failure mode when you ask for a "URL pinger in FastAPI" is code
that reaches for the synchronous `requests` library and calls it inside the
scheduled job — sometimes even wrapping the whole check loop in a background
thread. It *looks* fine and passes a quick test with one URL. The problem: a
synchronous `requests.get()` inside an async event loop **blocks the loop**, so
with a few dozen monitors the checks quietly serialize — one slow or timing-out
URL stalls every other check behind it, and the API's own request handling with
it.

The fix was to keep the whole path async and actually concurrent:

- `httpx.AsyncClient` instead of `requests` for the pings.
- `asyncio.gather(*(ping(m.url) for m in monitors))` in the scheduler so every
  monitor is checked **in parallel**, and one dead URL (up to its 10s timeout)
  can't hold up the rest.

```python
# scheduler.py — concurrent, non-blocking
results = await asyncio.gather(*(ping(m.url) for m in monitors))
for monitor, result in zip(monitors, results):
    session.add(HealthCheck(monitor_id=monitor.id, **result))
```

This is the kind of bug that doesn't show up until you're monitoring more than a
couple of URLs, which is exactly when it matters.

### 2. A compose race condition: "started" ≠ "ready"

The naive `docker-compose.yml` wires the backend to the database with:

```yaml
depends_on:
  - db
```

That only waits for the Postgres **container to start**, not for Postgres to be
**ready to accept connections**. Because the backend opens a connection on boot
(to create tables and run the first check), it wins the race on a cold
`docker compose up` and crashes with a connection-refused before Postgres
finishes initializing.

The fix was to gate the backend on an actual health check:

```yaml
db:
  healthcheck:
    test: ["CMD-SHELL", "pg_isready -U uptime -d uptime"]
    interval: 5s
    timeout: 5s
    retries: 5
backend:
  depends_on:
    db:
      condition: service_healthy
```

Now `docker compose up` comes up clean on the first try, which is the whole
point of the one-command requirement.

### A smaller one: Pydantic v2 attribute mapping

The response models attach a `latest_check` and `recent_checks` to each monitor,
but those aren't columns on the SQLAlchemy model. The clean approach that avoided
lazy-loading a relationship inside async code was to `model_validate()` the ORM
object for the scalar fields, then assign the check lists explicitly from a
separate ordered query — rather than letting Pydantic walk the ORM relationship
(which would trigger an async lazy-load and error out).

## What I'd have the AI do next (out of MVP scope)

- Move the check loop to a dedicated worker + queue so the backend can scale past
  one replica (called out in the README deployment sketch).
- Add per-monitor uptime %, alerting, and configurable per-URL intervals.
- Swap boot-time `create_all` for Alembic migrations.
