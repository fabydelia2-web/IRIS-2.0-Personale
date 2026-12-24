import { randomUUID } from 'node:crypto'
export function applyAgenda(items, action, now = Date.now()) {
  const rows = items.slice()
  if (action.op === 'add') {
    if (rows.length >= 150) throw Error('Agenda piena. Elimina prima qualche voce.')
    const end = Number(action.end)
    if (!Number.isFinite(end) || end <= now || end - now > 366 * 86400000)
      throw Error('Scegli una scadenza futura entro un anno.')
    const text = String(action.text || '')
      .trim()
      .slice(0, 220)
    rows.push({ id: randomUUID(), end, text, notified: false })
  } else if (action.op === 'dismiss') {
    return rows.filter((x) => x.id !== action.id)
  } else if (action.op === 'snooze') {
    const item = rows.find((x) => x.id === action.id)
    if (item) Object.assign(item, { end: now + 5 * 60000, notified: false })
  } else if (action.op === 'ack') {
    for (const item of rows) if (item.end <= now && action.ids.includes(item.id)) item.notified = true
  } else throw Error('Azione agenda non prevista.')
  return rows.sort((a, b) => a.end - b.end)
}
