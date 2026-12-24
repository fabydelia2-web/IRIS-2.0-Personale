export function createDisplayGrant(now = () => Date.now()) {
  let grant: { id: string; frame: unknown; until: number } | null = null
  return {
    select(id: string, ids: string[], frame: unknown, ttlMs = 10000) {
      grant = null
      if (!id) return false
      if (!ids.includes(id)) throw Error('Schermo non trovato.')
      grant = { id, frame, until: now() + ttlMs }
      return true
    },
    permits(frame: unknown, permission: string) {
      return !!grant && grant.until >= now() && grant.frame === frame && (permission === 'display-capture' || permission === 'media')
    },
    consume(frame: unknown) {
      const current = grant
      grant = null
      return current && current.until >= now() && current.frame === frame ? current.id : null
    },
    clear() { grant = null }
  }
}
