const small = [
  'zero',
  'uno',
  'due',
  'tre',
  'quattro',
  'cinque',
  'sei',
  'sette',
  'otto',
  'nove',
  'dieci',
  'undici',
  'dodici',
  'tredici',
  'quattordici',
  'quindici',
  'sedici',
  'diciassette',
  'diciotto',
  'diciannove'
]
const tens = [
  '',
  '',
  'venti',
  'trenta',
  'quaranta',
  'cinquanta',
  'sessanta',
  'settanta',
  'ottanta',
  'novanta'
]
const names = new Map([
  ['un', 1],
  ['una', 1],
  ['cento', 100]
])
for (let n = 0; n < 100; n++) {
  const base = tens[Math.floor(n / 10)],
    unit = n % 10
  const name =
    n < 20 ? small[n] : ([1, 8].includes(unit) ? base.slice(0, -1) : base) + (unit ? small[unit] : '')
  names.set(name, n)
}
export const spoken = (s: string) =>
  /^\d+$/.test(s) ? Number(s) : (names.get(s.toLowerCase().replace(/é$/, 'e')) ?? NaN)
export const seconds = (n: string, unit: string) =>
  spoken(n) * (unit.startsWith('or') ? 3600 : unit.startsWith('min') ? 60 : 1)
export function agendaIntent(raw: string, now = Date.now()) {
  const cmd = raw.trim().replace(/[.?!]+$/, '')
  if (
    /^(?:mostra(?:mi)? |leggi(?:mi)? |elenca )?(?:(?:i )?(?:miei )?promemoria|(?:la )?(?:mia )?agenda|(?:i )?timer attivi)$/i.test(
      cmd
    )
  )
    return ['agenda']
  const s = cmd.replace(/^(?:ricordami|(?:imposta |crea |aggiungi )?(?:un )?promemoria)\s+/i, '')
  if (s === cmd) return null
  const rel = s.match(
    /^(?:tra|fra)\s+([a-zé\d]+)\s+(second[oi]|minut[oi]|or[ae])[\s,:]+(?:di |che )?(.+)$/i
  )
  const abs = s.match(
    /^(?:(oggi|domani)\s+)?(?:alle|all['’])\s*([a-zé\d]+)(?:(?::| e )([a-zé\d]+))?[\s,]+(?:di |che )?(.+)$/i
  )
  const relAfter = s.match(
    /^(?:di |che )?(.+?)\s+(?:tra|fra)\s+([a-zé\d]+)\s+(second[oi]|minut[oi]|or[ae])$/i
  )
  const absAfter = s.match(
    /^(?:di |che )?(.+?)\s+(?:(oggi|domani)\s+)?(?:alle|all['’])\s*([a-zé\d]+)(?:(?::| e )([a-zé\d]+))?$/i
  )
  let end = 0,
    text = ''
  if (rel || relAfter) {
    const [, n, unit, phrase] = rel || [null, relAfter![2], relAfter![3], relAfter![1]]
    const delay = seconds(n!, unit!.toLowerCase())
    if (!Number.isFinite(delay) || delay <= 0) return ['alarm-error']
    end = now + 1000 * delay
    text = phrase!
  } else if (abs || absAfter) {
    const [, day, h, m, phrase] = abs || [null, absAfter![2], absAfter![3], absAfter![4], absAfter![1]]
    const d = new Date(now),
      hour = spoken(h!),
      minute = m ? (/^mezz[ao]$/i.test(m) ? 30 : /^un quarto$/i.test(m) ? 15 : spoken(m)) : 0
    if (!Number.isInteger(hour) || !Number.isInteger(minute) || hour > 23 || minute > 59)
      return ['alarm-error']
    if (day?.toLowerCase() === 'domani') d.setDate(d.getDate() + 1)
    d.setHours(hour, minute, 0, 0)
    if (d.getTime() <= now && !day) d.setDate(d.getDate() + 1)
    if (d.getTime() <= now || d.getHours() !== hour || d.getMinutes() !== minute) return ['alarm-error']
    end = d.getTime()
    text = phrase!
  } else return /^(?:tra |fra |oggi alle |domani alle |alle )/i.test(s) ? ['alarm-error'] : null
  if (!text.trim() || text.length > 220 || end - now > 366 * 86400000) return ['alarm-error']
  return ['reminder', { end, text: text.trim() }]
}
export const when = (end: number) =>
  new Date(end).toLocaleString('it-IT', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit'
  })
export const left = (end: number, now: number) => {
  let n = Math.max(0, Math.ceil((end - now) / 1000))
  const hours = Math.floor(n / 3600),
    minutes = Math.floor(n / 60) % 60
  return (
    (hours ? hours + ':' : '') + String(minutes).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0')
  )
}
