import { useCallback, useEffect, useState } from 'react'
import { checkNow, createMonitor, deleteMonitor, listMonitors } from './api'
import AddMonitorForm from './components/AddMonitorForm'
import MonitorCard from './components/MonitorCard'

const POLL_MS = 5000

export default function App() {
  const [monitors, setMonitors] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [lastUpdated, setLastUpdated] = useState(null)

  const refresh = useCallback(async () => {
    try {
      const data = await listMonitors()
      setMonitors(data)
      setError(null)
      setLastUpdated(new Date())
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    refresh()
    const t = setInterval(refresh, POLL_MS)
    return () => clearInterval(t)
  }, [refresh])

  const handleAdd = async (name, url) => {
    const created = await createMonitor(name, url)
    setMonitors((prev) => [...prev, created])
  }

  const handleDelete = async (id) => {
    await deleteMonitor(id)
    setMonitors((prev) => prev.filter((m) => m.id !== id))
  }

  const handleCheckNow = async (id) => {
    const updated = await checkNow(id)
    setMonitors((prev) => prev.map((m) => (m.id === id ? updated : m)))
  }

  const upCount = monitors.filter((m) => m.latest_check?.is_up).length
  const downCount = monitors.filter(
    (m) => m.latest_check && !m.latest_check.is_up
  ).length
  const pendingCount = monitors.filter((m) => !m.latest_check).length

  return (
    <div className="app">
      <header className="masthead">
        <div className="masthead__brand">
          <span className="pulse" aria-hidden="true" />
          <div>
            <h1>Uptime Monitor</h1>
            <p className="masthead__sub">Live endpoint health &amp; latency</p>
          </div>
        </div>
        <div className="summary">
          <div className="summary__item summary__item--up">
            <span className="summary__n">{upCount}</span>
            <span className="summary__l">up</span>
          </div>
          <div className="summary__item summary__item--down">
            <span className="summary__n">{downCount}</span>
            <span className="summary__l">down</span>
          </div>
          {pendingCount > 0 && (
            <div className="summary__item summary__item--pending">
              <span className="summary__n">{pendingCount}</span>
              <span className="summary__l">pending</span>
            </div>
          )}
        </div>
      </header>

      <AddMonitorForm onAdd={handleAdd} />

      {error && (
        <div className="banner banner--error">
          Couldn’t reach the API — {error}. Retrying every {POLL_MS / 1000}s…
        </div>
      )}

      <div className="statusline">
        <span>
          {monitors.length} monitored{' '}
          {monitors.length === 1 ? 'endpoint' : 'endpoints'}
        </span>
        {lastUpdated && (
          <span className="statusline__updated">
            refreshed {lastUpdated.toLocaleTimeString()}
          </span>
        )}
      </div>

      {loading ? (
        <div className="empty">Loading monitors…</div>
      ) : monitors.length === 0 ? (
        <div className="empty">
          <strong>No endpoints yet.</strong>
          <span>Add a URL above to start tracking its uptime.</span>
        </div>
      ) : (
        <div className="grid">
          {monitors.map((m) => (
            <MonitorCard
              key={m.id}
              monitor={m}
              onDelete={handleDelete}
              onCheckNow={handleCheckNow}
            />
          ))}
        </div>
      )}

      <footer className="foot">
        Checks run server-side on an interval · dashboard polls every{' '}
        {POLL_MS / 1000}s
      </footer>
    </div>
  )
}
