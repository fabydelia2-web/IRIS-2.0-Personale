import fs from 'node:fs'
import path from 'node:path'
import { randomUUID, createHash } from 'node:crypto'

export type MemoryKind = 'short' | 'long' | 'preference' | 'project' | 'activity' | 'semantic'
export type MemoryItem = {
  id: string
  fact: string
  checkpoint?: Record<string,string>
  origin?: 'user' | 'import' | 'inference'
  kind: MemoryKind
  userId: string
  projectId: string
  chatId: string
  createdAt: string
  updatedAt: string
  expiresAt?: string
  archivedAt?: string
  replacedBy?: string
}
const kinds = new Set<MemoryKind>(['short', 'long', 'preference', 'project', 'activity', 'semantic'])
const sensitive =
  /\b(password|passphrase|parola\s+d['’]?ordine|otp|codice\s+(?:di\s+accesso|di\s+recupero|fiscale)|recovery\s+code|api[_ -]?key|token|cvv|cvc|iban|numero\s+carta|carta\s+di\s+credito|numero\s+di\s+conto|private\s+key|chiave\s+privata|secret)\b/i
const norm = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('it')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

type Scope = Partial<Pick<MemoryItem, 'userId' | 'projectId' | 'chatId' | 'kind'>>
export type Review = (
  fact: string,
  candidates: string[]
) => Promise<{ index: number; oldValue: string; newValue: string } | undefined>
export type Vault = { encryptString: (value: string) => Buffer; decryptString: (bytes: Buffer) => string }
export type Embed = (texts: string[], signal: AbortSignal) => Promise<number[][] | undefined>
const aliases = [
  'auto automobile macchina vettura veicolo',
  'casa abitazione residenza domicilio abito vivo risiedo',
  'lavoro professione occupazione mestiere impiego lavoro',
  'pc computer portatile laptop',
  'brevi breve corte concise conciso sintetiche sintetico',
  'dettagliate complete lunghe estese approfondite',
  'preferisco preferenza preferito preferita favorito favorita prediligo',
  'colore colori tinta',
  'scuola istituto liceo',
  'telefono cellulare smartphone',
  'risposta risposte replicare rispondi',
  'file documento documenti',
  'cane cani cucciolo',
  'meteo tempo previsioni',
  'nome chiamo chiamami'
]
const concept = new Map(aliases.flatMap((group) => group.split(' ').map((t) => [t, group.split(' ')[0]] as const)))
const tokens = (s: string) => [
  ...new Set(
    norm(s)
      .split(' ')
      .filter(
        (t) =>
          t.length > 1 &&
          !/^(?:mi|ti|di|il|lo|la|le|gli|che|un|una|del|della|con|per|mio|mia|tuo|tua|cosa|come|quale|sono|dei|non|dove)$/.test(
            t
          )
      )
  )
]
const canonical = (t: string) => concept.get(t) || t
const sameScope = (x: MemoryItem, y: MemoryItem) =>
  x.userId === y.userId && x.projectId === y.projectId && x.chatId === y.chatId
// Only single-valued predicates may supersede a different value. Likes are multi-valued.
// Accetta solo dichiarazioni in prima persona e fatti brevi, mai domande o ipotesi.
export function localModelSize(fact:string) {
  if (/[?\n;]/.test(fact)) return
  const match = norm(fact).match(/^(?:(?:correzione|rettifica|in realta|oggi|ora|adesso|attualmente|da ora in poi) )?(?:io )?(?:uso|utilizzo|sono passat[oa](?: (?:da|dal) \d{1,3} ?b)? (?:a|al)|ho cambiato il modello locale con|il mio modello locale e|modello locale)(?: (?:un|il|al|uno|quello))?(?: modello)?(?: in)?(?: locale)?(?: da)? (\d{1,3}) ?b(?: di parametri)?$/)
  if (match && /(?:modello|locale|passat[oa])/.test(norm(fact))) return Number(match[1])
}
export function withoutObsoleteModel(text:string, current?:number) {
  if (!current || !/\b(?:modello|locale|passat[oa]|parametri)\b/i.test(text)) return true
  const sizes = [...text.matchAll(/\b(\d{1,3})\s*b\b/gi)]
  return !sizes.length || sizes.some(m => Number(m[1]) === current)
}
function claim(fact: string) {
  const size = localModelSize(fact)
  if (size) return {slot:'local-model-size',value:String(size),negative:false}
  const s = norm(fact).replace(/^(?:adesso|ora|oggi|da ora in poi|attualmente|invece) /, '')
  const keyed = fact.match(/^\s*([^:=\n]{2,70})\s*[:=]\s*(.+)$/)
  if (keyed) return { slot: 'key:' + norm(keyed[1]), value: norm(keyed[2]), negative: false }
  if (/[;\n]/.test(fact) || /\b(?:forse|vorrei|potrei|se|oppure)\b/.test(s)) return
  const negative = /^(?:non |non mi )/.test(s)
  const clean = s
    .replace(/^non /, '')
    .replace(/\bpiu /, '')
    .replace(/^(?:il |la )?(?:mio |mia )?/, '')
  const rules: [string, RegExp][] = [
    ['residenza', /^(?:vivo|abito|risiedo|mi sono trasferit[oa]) (?:ora |adesso )?(?:a|in) (.+)$/],
    ['nome', /^(?:mi chiamo|nome e|chiamami) (.+)$/],
    ['eta', /^ho (\d{1,3}) anni$/],
    ['professione', /^(?:lavoro come|professione e) (.+)$/],
    ['lingua', /^(?:lingua (?:preferita )?e|preferisco (?:le )?risposte in|rispondi(?:mi)? in) (.+)$/],
    [
      'lunghezza',
      /^(?:preferisco|voglio|prediligo) (?:le )?risposte (brevi|corte|concise|sintetiche|lunghe|complete|dettagliate|estese|approfondite)$/
    ],
    ['tema', /^(?:uso|preferisco|voglio) (?:il )?tema (chiaro|scuro)$/]
  ]
  for (const [slot, re] of rules) {
    const m = clean.match(re)
    if (m) return { slot, value: slot === 'lunghezza' ? canonical(m[1]) : m[1], negative }
  }
  const favorite = clean.match(/^([a-z ]{2,48}) (?:preferit[oa]|favorit[oa]) e (.+)$/)
  if (favorite)
    return { slot: 'preferito:' + favorite[1], value: favorite[2].replace(/^(?:il|lo|la) /, ''), negative }
  const like = clean.match(/^(?:mi piacciono|mi piace|amo|preferisco|prediligo) (.+)$/)
  if (like) return { slot: 'gusto:' + like[1], value: like[1], negative }
}
export function contradicts(oldFact: string, newFact: string) {
  const a = claim(oldFact),
    b = claim(newFact)
  if (!a || !b || a.slot !== b.slot) return false
  return a.value === b.value ? a.negative !== b.negative : !a.negative && !b.negative
}
function cosine(a: number[], b: number[]) {
  if (!a?.length || a.length !== b?.length || !a.every(Number.isFinite) || !b.every(Number.isFinite)) return 0
  let ab = 0,
    aa = 0,
    bb = 0
  for (let i = 0; i < a.length; i++) {
    ab += a[i] * b[i]
    aa += a[i] * a[i]
    bb += b[i] * b[i]
  }
  return ab / Math.sqrt(aa * bb) || 0
}
function rank(rows: MemoryItem[], query: string) {
  const terms = tokens(query).slice(0, 64)
  return rows
    .map((x) => {
      const words = new Set(tokens(x.fact)),
        related = new Set([...words].map(canonical))
      const score =
        terms.reduce((v, t) => v + (words.has(t) ? 1 : related.has(canonical(t)) ? 0.76 : 0), 0) /
        Math.max(1, terms.length)
      return { x, score }
    })
    .sort(order)
}
const order = (a, b) => b.score - a.score || b.x.updatedAt.localeCompare(a.x.updatedAt)
export class MemoryStore {
  constructor(
    private file: string,
    private now = () => Date.now(),
    private embed?: Embed,
    private vault?: Vault,
    private review?: Review
  ) {}
  private read(): MemoryItem[] {
    if (!fs.existsSync(this.file)) return []
    const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'))
    const rows =
      raw?.format === 'iris-protected-v1' && this.vault
        ? JSON.parse(this.vault.decryptString(Buffer.from(raw.data, 'base64')))
        : raw
    if (!Array.isArray(rows)) throw Error('Archivio memoria non valido. Nessun dato modificato.')
    return rows
      .filter((v) => v && typeof v.fact === 'string')
      .map((v) => {
        const stamp = String(v.timestamp || v.createdAt || new Date(0).toISOString())
        return {
          ...v,
          id:
            v.id ||
            'legacy-' +
              createHash('sha256')
                .update(stamp + '\0' + v.fact)
                .digest('hex')
                .slice(0, 32),
          kind: kinds.has(v.kind) ? v.kind : 'long',
          userId: String(v.userId || 'default'),
          projectId: String(v.projectId || ''),
          chatId: String(v.chatId || ''),
          createdAt: String(v.createdAt || stamp),
          updatedAt: String(v.updatedAt || stamp)
        }
      })
  }
  private write(items: MemoryItem[]) {
    fs.mkdirSync(path.dirname(this.file), { recursive: true })
    const tmp = this.file + '.' + randomUUID() + '.tmp'
    const encoded = JSON.stringify(items)
    const payload = this.vault
      ? JSON.stringify({ format: 'iris-protected-v1', data: this.vault.encryptString(encoded).toString('base64') })
      : encoded
    fs.writeFileSync(tmp, payload, { flag: 'wx' })
    fs.renameSync(tmp, this.file)
  }
  private active(x: MemoryItem) {
    return !x.archivedAt && (!x.expiresAt || Date.parse(x.expiresAt) > this.now())
  }
  list(filter: Scope = {}, archived = false) {
    return this.read().filter(
      (x) =>
        (archived ? !!x.archivedAt : this.active(x)) &&
        (!filter.userId || x.userId === filter.userId) &&
        (!filter.projectId || x.projectId === filter.projectId) &&
        (!filter.chatId || x.chatId === filter.chatId) &&
        (!filter.kind || x.kind === filter.kind)
    )
  }
  search(query: string, filter: Scope = {}) {
    return rank(this.list(filter), query)
      .filter((y) => y.score > 0)
      .map((y) => y.x)
  }
  async hybrid(query: string, filter: Scope = {}, chat = false, signal?: AbortSignal) {
    const items = this.list(chat ? { userId: filter.userId || 'default' } : filter).filter(
      (x) =>
        !chat || ((!x.projectId || x.projectId === filter.projectId) && (!x.chatId || x.chatId === filter.chatId))
    )
    const ranked = rank(items, query)
    if (/\b(?:modello|modelli|ollama|LLM|parametri)\b/i.test(query))
      for (const row of ranked) if (localModelSize(row.x.fact)) row.score += 1
    if (filter.projectId && /\b(?:riprendi|continua|prosegui|stato|prossimo passo)\b/i.test(query))
      for (const row of ranked)
        if (row.x.projectId === filter.projectId && row.x.checkpoint) row.score += 2
    if (this.embed && query.trim() && ranked.length && !sensitive.test(query)) {
      const deadline = AbortSignal.timeout(3800)
      const stop = signal ? AbortSignal.any([signal, deadline]) : deadline
      try {
        for (let i = 0; i < ranked.length; i += 32) {
          stop.throwIfAborted()
          const group = ranked.slice(i, i + 32)
          const vectors = await this.embed([query.slice(0, 1500), ...group.map((y) => y.x.fact)], stop)
          if (!vectors || vectors.length !== group.length + 1) break
          group.forEach((y, j) => {
            const sim = cosine(vectors[0], vectors[j + 1])
            if (sim >= 0.45) y.score += 0.85 * sim
          })
        }
      } catch {
        signal?.throwIfAborted()
      } // Local model missing or busy: preserve lexical and synonym ranking.
    }
    const current = new Map(this.list({ userId: filter.userId }).map((x) => [x.id, x]))
    const now = this.now()
    for (const row of ranked) {
      if (!(row.score > 0)) continue
      const age = Math.max(0, now - Date.parse(row.x.updatedAt))
      const recent = Number.isFinite(age) ? 1 / (1 + age / 2592000000) : 0
      const project = filter.projectId && row.x.projectId === filter.projectId
      const important = ['preference','project'].includes(row.x.kind)
      row.score *= 1 + 0.12 * recent + (project ? 0.35 : 0) + (important ? 0.1 : 0)
    }
    return ranked
      .filter((y) => y.score > 0 && current.get(y.x.id)?.fact === y.x.fact && current.get(y.x.id)?.updatedAt === y.x.updatedAt)
      .sort(order)
      .map((y) => y.x)
  }
  private merge(rows: MemoryItem[], input: Partial<MemoryItem>, edit?: MemoryItem) {
    const fact = String(input.fact ?? '')
      .replace(/\0/g, '')
      .trim()
      .slice(0, 2000)
    if (!fact) throw Error('Il ricordo è vuoto.')
    if (sensitive.test(fact)) throw Error('Questo testo sembra contenere dati sensibili e non viene memorizzato.')
    const now = new Date(this.now()).toISOString()
    const kind = kinds.has(input.kind!) ? input.kind! : 'long'
    const checkpoint:Record<string,string> = {}
    if (kind === 'project' && input.checkpoint && input.projectId?.trim()) {
      for (const key of ['state','decisions','files','issues','next']) {
        const value = String(input.checkpoint[key] || '').trim().slice(0,350)
        if (sensitive.test(value)) throw Error('Il progetto contiene dati sensibili.')
        if (value) checkpoint[key] = value
      }
    }
    const next: MemoryItem = {
      origin: input.origin === 'import' || input.origin === 'inference' ? input.origin : 'user',
      ...(Object.keys(checkpoint).length ? {checkpoint} : {}),
      id: edit?.id || randomUUID(),
      fact,
      kind,
      userId: String(input.userId || 'default').slice(0, 80),
      projectId: String(input.projectId || '').slice(0, 100),
      chatId: String(input.chatId || '').slice(0, 100),
      createdAt: edit?.createdAt || now,
      updatedAt: now,
      ...(kind === 'short' ? { expiresAt: new Date(this.now() + 86400000).toISOString() } : {})
    }
    const peers = rows.filter((x) => x !== edit && sameScope(x, next) && this.active(x))
    if (next.checkpoint) {
      const previous = edit?.checkpoint && sameScope(edit,next) ? edit : peers.find(x => x.checkpoint)
      if (previous?.checkpoint) {
        if (next.origin !== 'user' && (!previous.origin || previous.origin === 'user')) return previous
        next.checkpoint = {...previous.checkpoint,...next.checkpoint}
      }
    }
    const size = localModelSize(fact)
    const duplicate = peers.find((x) => norm(x.fact) === norm(fact) ||
      (size && localModelSize(x.fact) === size))
    if (next.origin !== 'user') {
      const confirmed = peers.find(x => (!x.origin || x.origin === 'user') &&
        (contradicts(x.fact,fact) || x === duplicate))
      if (confirmed) return confirmed
    }
    if (!edit && duplicate && duplicate.kind !== 'short' && kind === 'short') return duplicate
    const target = edit || duplicate
    if (target) {
      if (target.checkpoint && !next.checkpoint && next.kind === 'project' && sameScope(target,next)) next.checkpoint = target.checkpoint
      next.id = target.id
      next.createdAt = target.createdAt
      rows[rows.indexOf(target)] = next
    } else rows.push(next)
    for (const x of peers) {
      if (x === target || (kind === 'short' && x.kind !== 'short')) continue
      if (next.origin === 'inference' && x.origin !== 'inference') continue
      if (x === duplicate || contradicts(x.fact, fact) ||
          (next.checkpoint && x.checkpoint && x.kind === 'project')) {
        x.archivedAt = now
        x.replacedBy = next.id
      }
    }
    return next
  }
  deleteUser(userId: string) {
    this.write(this.read().filter((item) => item.userId !== userId))
  }
  currentModel(scope:Scope = {}) {
    return this.list({userId:scope.userId || 'default'}).filter(x =>
      x.origin !== 'inference' && x.projectId === (scope.projectId || '') &&
      x.chatId === (scope.chatId || '') && !!localModelSize(x.fact))
      .sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt))[0]
  }
  async remember(input: Partial<MemoryItem> & { fact: string }) {
    // Constrain the semantic check to recent, active facts in the exact same scope.
    const snapshot = this.read(),
      probe = this.merge(snapshot, input)
    const candidates = snapshot
      .filter(
        (x) =>
          x.id !== probe.id &&
          sameScope(x, probe) &&
          this.active(x) &&
          !sensitive.test(x.fact) &&
          (!claim(probe.fact) || !claim(x.fact))
      )
      .slice(-12)
    if (!this.review || !candidates.length || probe.kind === 'short' || input.origin === 'inference' || probe.checkpoint || localModelSize(probe.fact)) return this.upsert(input)
    const match = await this.review(
      probe.fact,
      candidates.map((x) => x.fact)
    ).catch(() => undefined)
    const rows = this.read(),
      next = this.merge(rows, input)
    if (
      match &&
      Number.isInteger(match.index) &&
      typeof match.oldValue === 'string' &&
      typeof match.newValue === 'string'
    ) {
      const prior = candidates[match.index]
      const row =
        prior && rows.find((x) => x.id === prior.id && x.fact === prior.fact && x.updatedAt === prior.updatedAt)
      if (
        row &&
        row.id !== next.id &&
        this.active(row) &&
        sameScope(row, next) &&
        norm(match.oldValue) &&
        norm(match.newValue) &&
        norm(match.oldValue) !== norm(match.newValue) &&
        row.fact.includes(match.oldValue) &&
        next.fact.includes(match.newValue)
      ) {
        row.archivedAt = next.updatedAt
        row.replacedBy = next.id
      }
    }
    this.write(rows)
    return next
  }
  upsert(input: Partial<MemoryItem> & { fact: string }) {
    const rows = this.read(),
      result = this.merge(rows, input)
    this.write(rows)
    return result
  }
  update(id: string, patch: Partial<MemoryItem>) {
    const rows = this.read(),
      old = rows.find((x) => x.id === id)
    if (!old) throw Error('Ricordo non trovato.')
    const result = this.merge(rows, { ...old, origin:'user', fact: patch.fact ?? old.fact, kind: patch.kind || old.kind }, old)
    this.write(rows)
    return result
  }
  delete(id: string) {
    const rows = this.read(),
      next = rows.filter((x) => x.id !== id)
    if (next.length === rows.length) return false
    this.write(next)
    return true
  }
  import(data: unknown) {
    const incoming = Array.isArray(data) ? data : (data as any)?.items
    if (!Array.isArray(incoming) || incoming.length > 5000 || JSON.stringify(data).length > 5000000)
      throw Error('Esportazione memoria non valida.')
    const rows = this.read()
    let imported = 0
    for (const item of incoming) {
      if (
        !item ||
        typeof item.fact !== 'string' ||
        item.archivedAt ||
        (item.expiresAt && Date.parse(item.expiresAt) <= this.now())
      )
        continue
      this.merge(rows, { ...item, origin:item.origin === 'inference' ? 'inference' : 'import' })
      imported++
    }
    this.write(rows)
    return { imported }
  }
  export(filter: Scope = {}) {
    return { format: 'iris-memory-v1', exportedAt: new Date(this.now()).toISOString(), items: this.list(filter) }
  }
}
