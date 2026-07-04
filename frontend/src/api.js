const BASE = '/api'

async function req(path, opts = {}) {
  const res = await fetch(BASE + path, {
    headers: { 'Content-Type': 'application/json' },
    ...opts,
  })

  if (!res.ok) {
    let detail = `Request failed (${res.status})`
    try {
      const body = await res.json()
      if (body?.detail) {
        detail =
          typeof body.detail === 'string'
            ? body.detail
            : body.detail[0]?.msg || detail
      }
    } catch {
      /* non-JSON error body; keep the default message */
    }
    throw new Error(detail)
  }

  if (res.status === 204) return null
  return res.json()
}

export const listMonitors = () => req('/monitors')
export const createMonitor = (name, url) =>
  req('/monitors', { method: 'POST', body: JSON.stringify({ name, url }) })
export const deleteMonitor = (id) => req(`/monitors/${id}`, { method: 'DELETE' })
export const checkNow = (id) => req(`/monitors/${id}/check`, { method: 'POST' })
