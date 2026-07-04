import { useState } from 'react'

export default function AddMonitorForm({ onAdd }) {
  const [name, setName] = useState('')
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)

  const submit = async () => {
    setErr(null)
    if (!name.trim() || !url.trim()) {
      setErr('Enter both a name and a URL.')
      return
    }
    setBusy(true)
    try {
      await onAdd(name.trim(), url.trim())
      setName('')
      setUrl('')
    } catch (e) {
      setErr(e.message)
    } finally {
      setBusy(false)
    }
  }

  const onKey = (e) => {
    if (e.key === 'Enter') submit()
  }

  return (
    <div className="addbar">
      <div className="addbar__fields">
        <input
          className="input"
          placeholder="Name — e.g. Marketing site"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={onKey}
          aria-label="Monitor name"
        />
        <input
          className="input input--mono"
          placeholder="https://example.com"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={onKey}
          aria-label="URL to monitor"
        />
        <button className="btn btn--primary" onClick={submit} disabled={busy}>
          {busy ? 'Adding…' : 'Add endpoint'}
        </button>
      </div>
      {err && <div className="addbar__err">{err}</div>}
    </div>
  )
}
