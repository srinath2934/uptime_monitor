import LatencyStrip from './LatencyStrip'

function timeAgo(iso) {
  if (!iso) return '—'
  const secs = Math.floor((Date.now() - new Date(iso).getTime()) / 1000)
  if (secs < 5) return 'just now'
  if (secs < 60) return `${secs}s ago`
  const mins = Math.floor(secs / 60)
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  return `${hrs}h ago`
}

export default function MonitorCard({ monitor, onDelete, onCheckNow }) {
  const c = monitor.latest_check
  const state = !c ? 'pending' : c.is_up ? 'up' : 'down'

  const check = async () => {
    try {
      await onCheckNow(monitor.id)
    } catch {
      /* surfaced via the polling error banner */
    }
  }

  const remove = async () => {
    if (!window.confirm(`Remove "${monitor.name}"?`)) return
    try {
      await onDelete(monitor.id)
    } catch {
      /* surfaced via the polling error banner */
    }
  }

  return (
    <article className={`card card--${state}`}>
      <div className="card__top">
        <div className="card__id">
          <span className={`dot dot--${state}`} />
          <div className="card__names">
            <h3>{monitor.name}</h3>
            <a
              className="card__url"
              href={monitor.url}
              target="_blank"
              rel="noreferrer"
            >
              {monitor.url}
            </a>
          </div>
        </div>
        <span className={`badge badge--${state}`}>{state}</span>
      </div>

      <div className="card__metrics">
        <div className="metric">
          <span className="metric__v">
            {c?.is_up && c?.response_time_ms != null
              ? Math.round(c.response_time_ms)
              : '—'}
            <span className="metric__u">ms</span>
          </span>
          <span className="metric__l">latency</span>
        </div>
        <div className="metric">
          <span className="metric__v">{c?.status_code ?? '—'}</span>
          <span className="metric__l">status</span>
        </div>
        <div className="metric">
          <span className="metric__v metric__v--sm">
            {timeAgo(c?.checked_at)}
          </span>
          <span className="metric__l">checked</span>
        </div>
      </div>

      {c && !c.is_up && c.error && (
        <div className="card__error">{c.error}</div>
      )}

      <LatencyStrip checks={monitor.recent_checks} />

      <div className="card__actions">
        <button className="btn btn--ghost" onClick={check}>
          Check now
        </button>
        <button className="btn btn--danger" onClick={remove}>
          Remove
        </button>
      </div>
    </article>
  )
}
