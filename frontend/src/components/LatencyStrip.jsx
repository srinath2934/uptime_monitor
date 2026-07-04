// Signature element: a compact strip of the most recent checks.
// Bar height encodes response time; color encodes up/down.
export default function LatencyStrip({ checks }) {
  if (!checks || checks.length === 0) {
    return <div className="strip strip--empty">awaiting first checks</div>
  }

  const times = checks
    .filter((c) => c.is_up && c.response_time_ms != null)
    .map((c) => c.response_time_ms)
  const max = times.length ? Math.max(...times) : 1

  return (
    <div className="strip" role="img" aria-label="Recent response times">
      {checks.map((c) => {
        const height =
          c.is_up && c.response_time_ms != null
            ? Math.max(10, (c.response_time_ms / max) * 100)
            : 100
        const label = c.is_up
          ? `${Math.round(c.response_time_ms)} ms`
          : c.error || 'down'
        return (
          <span
            key={c.id}
            className={`strip__bar strip__bar--${c.is_up ? 'up' : 'down'}`}
            style={{ height: `${height}%` }}
            title={label}
          />
        )
      })}
    </div>
  )
}
