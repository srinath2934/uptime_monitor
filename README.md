# Uptime Monitor

A lightweight, full-stack uptime monitor. It periodically pings a list of
registered URLs and shows, for each one, whether it's **up** or **down**, its
latest response time, HTTP status, and a strip of recent checks.

- **Backend** — FastAPI + APScheduler + httpx, storing every check in Postgres.
- **Frontend** — React (Vite), a live dashboard that polls the API every 5s.
- **Orchestration** — one `docker compose up`, three containers (db, backend, frontend).

```
uptime-monitor/
├── backend/            # FastAPI pinging + metric-logging API
├── frontend/           # React status dashboard
└── docker-compose.yml  # db + backend + frontend
```

---

## 1-line setup

```bash
docker compose up --build
```

Then open **http://localhost:3000**.

| Service   | URL                            |
| --------- | ------------------------------ |
| Dashboard | http://localhost:3000          |
| API       | http://localhost:8000/api      |
| API docs  | http://localhost:8000/docs     |

The backend creates its tables on first boot and runs an initial check
immediately, so the dashboard has data as soon as it loads. Checks then repeat
every 60s (configurable via `CHECK_INTERVAL_SECONDS`).

---

## Testing steps — verifying up/down detection

Once the stack is running, from the dashboard at http://localhost:3000:

1. **Add a healthy URL.**
   - Name: `Example` · URL: `https://example.com`
   - It appears with a green **up** badge, an HTTP `200`, and a latency in ms.

2. **Add an intentionally broken URL.**
   - Name: `Broken` · URL: `https://this-domain-does-not-exist-9f8a7.invalid`
   - Within a moment it shows a red **down** badge and a
     `Connection failed (...)` reason. (A URL that resolves but returns 5xx,
     or `http://localhost:9999`, works equally well to force a down state.)

3. **Watch it update live.** The dashboard polls every 5s and the server
   re-checks every 60s. Use **Check now** on any card to force an immediate
   re-check without waiting.

### Verifying from the API directly (optional)

```bash
# Register a healthy URL
curl -X POST http://localhost:8000/api/monitors \
  -H 'Content-Type: application/json' \
  -d '{"name":"Example","url":"https://example.com"}'

# Register a broken URL
curl -X POST http://localhost:8000/api/monitors \
  -H 'Content-Type: application/json' \
  -d '{"name":"Broken","url":"https://this-domain-does-not-exist-9f8a7.invalid"}'

# List monitors with their latest status
curl http://localhost:8000/api/monitors
```

The healthy monitor returns `"is_up": true` with a `status_code` and
`response_time_ms`; the broken one returns `"is_up": false` with an `error`.

---

## API reference

| Method   | Path                          | Purpose                              |
| -------- | ----------------------------- | ------------------------------------ |
| `GET`    | `/api/monitors`               | List monitors + latest/recent checks |
| `POST`   | `/api/monitors`               | Register a URL (`{name, url}`)        |
| `GET`    | `/api/monitors/{id}`          | One monitor with recent checks       |
| `POST`   | `/api/monitors/{id}/check`    | Force an immediate re-check          |
| `DELETE` | `/api/monitors/{id}`          | Remove a monitor and its history     |
| `GET`    | `/api/health`                 | Liveness probe                       |

A monitor is **up** when it returns any HTTP status `< 400`. Timeouts and
connection errors are recorded as **down** with a human-readable reason.

---

## Running without Docker (local dev)

```bash
# Terminal 1 — Postgres (or point DATABASE_URL at your own)
docker run --rm -e POSTGRES_USER=uptime -e POSTGRES_PASSWORD=uptime \
  -e POSTGRES_DB=uptime -p 5432:5432 postgres:16-alpine

# Terminal 2 — backend
cd backend
pip install -r requirements.txt
uvicorn app.main:app --reload

# Terminal 3 — frontend (Vite dev server proxies /api to :8000)
cd frontend
npm install
npm run dev
```

---

## Deployment sketch

This MVP maps cleanly onto a small managed footprint on any cloud. The shape:

```
            ┌──────────────┐
  users ───▶│  CDN / HTTPS │  (static frontend: S3 + CloudFront,
            └──────┬───────┘   or any static host)
                   │ /api/*
            ┌──────▼───────┐
            │   Backend    │  container on ECS Fargate / Cloud Run
            │ (FastAPI +   │  1 task; the APScheduler loop lives
            │  scheduler)  │  in-process — no separate worker for MVP
            └──────┬───────┘
                   │
            ┌──────▼───────┐
            │  Postgres    │  managed RDS / Cloud SQL
            └──────────────┘
```

- **Frontend**: build the static bundle and serve it from object storage behind
  a CDN. Route `/api/*` to the backend (CloudFront behavior / load-balancer rule).
- **Backend**: one container image (the `backend/` Dockerfile) on ECS Fargate or
  Cloud Run. `DATABASE_URL` comes from a secrets manager. Because the scheduler
  runs inside the process, a **single** task is correct for this MVP — running
  multiple replicas would multiply the checks. To scale past that, the check loop
  would move out to a dedicated worker + a queue.
- **Database**: managed Postgres (RDS / Cloud SQL), smallest instance class.

A minimal Terraform sketch (illustrative, not production-hardened):

```hcl
# Managed Postgres
resource "aws_db_instance" "uptime" {
  identifier        = "uptime-db"
  engine            = "postgres"
  engine_version    = "16"
  instance_class    = "db.t4g.micro"
  allocated_storage = 20
  db_name           = "uptime"
  username          = "uptime"
  password          = var.db_password   # from a secret, not source control
  skip_final_snapshot = true
}

# Backend service (Fargate) — single task for the in-process scheduler
resource "aws_ecs_service" "backend" {
  name            = "uptime-backend"
  cluster         = aws_ecs_cluster.main.id
  task_definition = aws_ecs_task_definition.backend.arn
  desired_count   = 1
  launch_type     = "FARGATE"
  # DATABASE_URL injected as a task env var / secret pointing at the RDS endpoint
}

# Frontend static hosting
resource "aws_s3_bucket" "frontend" {
  bucket = "uptime-monitor-frontend"
}
# + CloudFront distribution with an /api/* behavior routed to the backend ALB
```

---

## Notes & trade-offs (intentional MVP scope)

- **In-process scheduler.** For a few dozen URLs, APScheduler inside the FastAPI
  process is the right amount of machinery — no Celery, no broker. The trade-off
  (single backend replica) is documented above.
- **Tables auto-created on boot** instead of migrations. Fine for an MVP; swap in
  Alembic when the schema starts changing.
- **UI polling** (every 5s) rather than WebSockets/SSE — simplest thing that
  reflects real-time data for this scale.

See [`AI_LOG.md`](./AI_LOG.md) for how this was built with AI assistance.
