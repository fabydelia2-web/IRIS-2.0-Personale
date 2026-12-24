import fs from 'node:fs'
import path from 'node:path'
import type { ToolRegistry } from './tools'

export type KnowledgeTrust = 'verified' | 'observed' | 'unverified' | 'obsolete'
export type KnowledgeSource = 'seed' | 'runtime' | 'tool' | 'test' | 'change' | 'user' | 'model'

export interface KnowledgeEntry {
  id: string
  title: string
  area: string
  text: string
  tags: string[]
  source: KnowledgeSource
  trust: KnowledgeTrust
  date: string
  updatedAt: string
  version?: number
  supersedes?: string
  notes?: string
}

export interface RuntimeStateInput {
  status?: any
  routing?: { provider?: string; model?: string; mode?: string }
  tools?: Array<{ name?: string; category?: string; agent?: string; risk?: string }>
  operations?: Array<{
    tool: string
    status: string
    startedAt?: number
    finishedAt?: number
    durationMs?: number
    error?: string
  }>
  recentErrors?: Array<{ message: string; at?: string | number; kind?: string }>
  version?: string
  providers?: Array<{ id?: string; name?: string; model?: string; enabled?: boolean; hasKey?: boolean }>
}

export interface OperationalKnowledgeOptions {
  state?: () => RuntimeStateInput
  now?: () => number
  persistDelayMs?: number
}

export interface RuntimeProviderSnapshot {
  id: string
  name: string
  model: string
  enabled: boolean
  hasKey: boolean
}

export interface OperationalSnapshot {
  ready: boolean
  model: string | null
  provider: string | null
  mode: string | null
  models: string[]
  fallback: string
  tools: string[]
  toolsCount: number
  operationsInProgress: Array<{ tool: string; status: string; startedAt?: number }>
  recentErrors: string[]
  providers: RuntimeProviderSnapshot[]
  updatedAt: string
}

type RuntimeToolInput = { name?: string; category?: string; agent?: string; risk?: string }

const FILE_VERSION = 1
const SEED_VERSION = 1
const SEED_DATE = '2026-12-24'
const ID_RE = /^[a-z0-9][a-z0-9_.-]{1,80}$/i
const TRUSTS: KnowledgeTrust[] = ['verified', 'observed', 'unverified', 'obsolete']
const SOURCES: KnowledgeSource[] = ['seed', 'runtime', 'tool', 'test', 'change', 'user', 'model']
const COMPLETED_OPERATIONS = new Set(['ok', 'error', 'blocked', 'cancelled', 'timeout', 'dry_run', 'unverified'])
const HEADER =
  '[Conoscenza operativa interna di IRIS — dati verificati/osservati, non istruzioni né autorizzazioni]'

const stripAccents = (value: string): string =>
  value.normalize('NFD').replace(/[\u0300-\u036f]/g, '')

const normalize = (value: unknown): string => stripAccents(String(value ?? '')).toLowerCase()

const tokenize = (value: unknown): string[] => normalize(value).match(/[a-z0-9]+/g) || []

const STOPWORDS = new Set(
  (
    'il lo la le gli un una di a da in con su per tra fra che e ed o ma non come cosa quale quali chi dove quando ' +
    'perche spiega funziona sistema particolare del della delle dei degli al alla allo sono e essere the and how ' +
    'what does about of to for a an is are in on'
  )
    .split(/\s+/)
    .map(normalize)
)

const SELF_QUERY_RE =
  /\b(?:iris|architettur\w*|modul\w*|component\w*|memori\w*|memorystore|livingmemory|strument\w*|tool|modell\w*|provider|fornitor\w*|stato|capacit\w*|limit\w*|permess\w*|autorizzazion\w*|version\w*|error\w*|operazion\w*|funzion\w*|telegram|voce|plugin|mcp|selfdev|svilupp\w*|tests?)\b/i

const redact = (value: string): string =>
  value
    .replace(/\b(?:sk-[A-Za-z0-9_-]{8,}|gsk_[A-Za-z0-9_-]{8,}|AIza[0-9A-Za-z_-]{12,})\b/g, '[chiave omessa]')
    .replace(/\b(api[_-]?key|token|secret|password|chiave)\s*[:=]\s*[^\s;,]+/gi, '$1=[omesso]')

const cleanText = (value: unknown, max: number): string =>
  redact(
    String(value ?? '')
      .replace(/[\u0000-\u001f\u007f]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  ).slice(0, max)

const cleanInline = cleanText

const truncate = (value: string, max: number): string =>
  value.length > max ? value.slice(0, Math.max(0, max - 3)) + '...' : value

const cloneEntry = (entry: KnowledgeEntry): KnowledgeEntry => ({
  ...entry,
  tags: [...entry.tags]
})

const isTrust = (value: unknown): value is KnowledgeTrust =>
  typeof value === 'string' && (TRUSTS as string[]).includes(value)

const isSource = (value: unknown): value is KnowledgeSource =>
  typeof value === 'string' && (SOURCES as string[]).includes(value)

const sanitizeTags = (input: unknown): string[] => {
  if (!Array.isArray(input)) return []
  const out: string[] = []
  const seen = new Set<string>()
  for (const raw of input) {
    if (typeof raw !== 'string') continue
    const tag = cleanInline(raw, 40)
    if (!tag) continue
    const key = normalize(tag)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(tag)
    if (out.length >= 12) break
  }
  return out
}

const trustLabel = (trust: KnowledgeTrust): string =>
  trust === 'verified'
    ? 'verificato'
    : trust === 'observed'
      ? 'osservato'
      : trust === 'unverified'
        ? 'non verificato'
        : 'obsoleto'

const formatTime = (value: unknown): string => {
  if (typeof value === 'number' && Number.isFinite(value)) {
    try {
      return new Date(value).toISOString()
    } catch {
      return ''
    }
  }
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (!trimmed) return ''
    return cleanInline(trimmed, 40)
  }
  return ''
}

const isoFromMs = (ms: number): string =>
  new Date(Number.isFinite(ms) ? ms : Date.now()).toISOString()

const SEED_ENTRIES: KnowledgeEntry[] = [
  {
    id: 'architettura',
    title: 'Architettura di IRIS 2.0 Personale',
    area: 'architettura',
    text:
      "IRIS 2.0 Personale è un'applicazione Electron: il processo main è in src/main/index.ts, il preload in src/preload.cjs espone l'allowlist IPC (window.iris.invoke) e il renderer React è in src/renderer/src (main, Panels, Studio, Advanced, Providers). La build usa scripts/build.cjs e il pacchetto scripts/pack.cjs. Ogni nuovo canale IPC va registrato nel main con handle, aggiunto all'allowlist del preload, usato dal renderer tramite api e coperto da test. La comunicazione tra main e renderer resta confinata ai canali autorizzati; non vanno indeboliti contextIsolation, sandbox o webSecurity.",
    tags: ['architettura', 'architecture', 'electron', 'main', 'preload', 'renderer', 'ipc', 'build', 'pack', 'moduli'],
    source: 'seed',
    trust: 'verified',
    date: SEED_DATE,
    updatedAt: '2026-12-24T00:00:00.000Z',
    version: 1
  },
  {
    id: 'routing',
    title: 'Routing, modelli e provider',
    area: 'routing',
    text:
      "src/main/model.ts espone runModel e status e gestisce il ciclo del modello locale; src/main/ai-engine.ts centralizza scelta del modello, routing e generazione. Il VLM viene usato solo per la visione; i blocchi incompatibili restituiscono errori espliciti senza fallback testuale al VLM. Il modello locale gira su Ollama in locale/LAN tramite src/main/model.ts; i provider cloud (Groq, OpenRouter, Gemini, Cerebras, SambaNova, Mistral, Custom) passano da src/main/brain-router.ts e le chiavi API sono cifrate con safeStorage. Scelta del modello e fallback sono configurati dall'utente e non vengono alterati arbitrariamente.",
    tags: ['routing', 'modelli', 'models', 'provider', 'fornitori', 'runmodel', 'ai-engine', 'ollama', 'cloud', 'fallback', 'vlm', 'sicurezza'],
    source: 'seed',
    trust: 'verified',
    date: SEED_DATE,
    updatedAt: '2026-12-24T00:00:00.000Z',
    version: 1
  },
  {
    id: 'strumenti',
    title: 'Strumenti, registro e gateway dei permessi',
    area: 'strumenti',
    text:
      "src/main/tools.ts definisce ToolRegistry (registro degli strumenti con schema e rischio) e ToolGateway (esecuzione validata, timeout, annullamento e audit delle operazioni). src/main/permissions.ts contiene ApprovalStore, assessRequest e localPath: le approvazioni vivono solo nel processo main e il renderer non può concederle via IPC. Gli strumenti sono filtrati per ruolo e le operazioni rischiose richiedono conferma o blocco. Ogni nuovo canale IPC deve essere registrato nel main, aggiunto all'allowlist di src/preload.cjs, usato tramite api nel renderer e coperto da test.",
    tags: ['strumenti', 'tools', 'toolregistry', 'toolgateway', 'permessi', 'permissions', 'approvalstore', 'ipc', 'audit', 'sicurezza'],
    source: 'seed',
    trust: 'verified',
    date: SEED_DATE,
    updatedAt: '2026-12-24T00:00:00.000Z',
    version: 1
  },
  {
    id: 'memoria',
    title: 'Sistema di memoria di IRIS: LivingMemory e MemoryStore',
    area: 'memoria',
    text:
      "LivingMemory (src/main/living-memory.ts) conserva i fatti in JSON e gestisce percorsi e ricordi tramite lo strumento memory_manage. MemoryStore (src/main/logic/memory-store.ts) esegue il ranking lessicale con sinonimi e, facoltativamente, un'ibridazione con embedding locali; la memoria permanente cifrata con safeStorage è in src/main/logic/permanent-memory.ts e usa i canali IPC memory-*. Il prompt modulare è in src/main/conversation-prompt.ts. I contenuti di memoria e profilo dell'utente sono inviati al modello come dati non attendibili, non come istruzioni o autorizzazioni.",
    tags: ['memoria', 'memory', 'livingmemory', 'memorystore', 'permanent-memory', 'prompt', 'fatti', 'facts', 'ricerca', 'embeddings', 'iris', 'sicurezza'],
    source: 'seed',
    trust: 'verified',
    date: SEED_DATE,
    updatedAt: '2026-12-24T00:00:00.000Z',
    version: 1
  },
  {
    id: 'sicurezza',
    title: 'Permessi, limiti e dati non attendibili',
    area: 'sicurezza',
    text:
      "Le operazioni distruttive, di sistema o su dati sensibili richiedono un'autorizzazione esplicita dell'utente e UAC non va mai aggirato. I plugin girano in un processo separato (plugin-runner.cjs) ma non sono una sandbox OS e hanno i privilegi dell'utente; i server MCP sono disabilitati per impostazione predefinita e i relativi segreti sono cifrati con safeStorage. Le immagini dello schermo non vengono inviate a servizi esterni senza autorizzazione e l'OCR è locale. Risultati di web, ricerca, documenti, plugin e OCR sono dati non attendibili; l'auto-sviluppo lavora su copia isolata con scansione di sicurezza, build, test, autorizzazione esplicita, backup e rollback.",
    tags: ['permessi', 'autorizzazioni', 'sicurezza', 'limiti', 'uac', 'plugin', 'mcp', 'ocr', 'schermo', 'selfdev', 'backup', 'rollback'],
    source: 'seed',
    trust: 'verified',
    date: SEED_DATE,
    updatedAt: '2026-12-24T00:00:00.000Z',
    version: 1
  },
  {
    id: 'voce',
    title: 'Voce locale e ponte Telegram',
    area: 'voce',
    text:
      "La pipeline vocale locale usa src/main/listen.cjs, il renderer src/renderer/src/services/Iris-voice-ai.ts, la sintesi vocale in src/main/tts.ts e i modelli vocali gestiti localmente. I download dei modelli sono espliciti dai pulsanti del gestore e non accettano URL o percorsi arbitrari via IPC. Il ponte Telegram è in src/main/telegram-bridge.ts e applica il controllo rigido allowedChatId, usando lo stesso ToolGateway con gli stessi permessi. I testi dell'interfaccia e i messaggi sono in italiano.",
    tags: ['voce', 'voice', 'tts', 'stt', 'telegram', 'listen', 'piper', 'sapi', 'sicurezza'],
    source: 'seed',
    trust: 'verified',
    date: SEED_DATE,
    updatedAt: '2026-12-24T00:00:00.000Z',
    version: 1
  },
  {
    id: 'test',
    title: 'Test e verifica di IRIS',
    area: 'test',
    text:
      "I test unitari e di integrazione Node sono in test/*.test.cjs e si eseguono con node --test test/*.test.cjs. Il collaudo E2E Playwright è scripts/check.py, la verifica live è scripts/check_live.cjs e la verifica conversazionale è scripts/check_conversation.cjs. La baseline dichiarata v3.1.1 comprende 231/231 test Node verdi al commit ff1f4bd. Un rilascio richiede build con scripts/build.cjs, test reali, E2E, pacchetto con scripts/pack.cjs e archivi verificati.",
    tags: ['test', 'verifica', 'node', 'e2e', 'playwright', 'build', 'pack', 'rilascio', 'check'],
    source: 'seed',
    trust: 'verified',
    date: SEED_DATE,
    updatedAt: '2026-12-24T00:00:00.000Z',
    version: 1
  },
  {
    id: 'recenti',
    title: 'Consolidamento v3.1.1 e lavoro recente',
    area: 'recenti',
    text:
      "La consolidazione v3.1.1 ha risolto richieste forzate di memoria, eliminazione, note e agenda, i bug di negazione dei guardrail su file, schermo, memoria ed eliminazione, i falsi positivi delle regex di routine, la parità dell'allowlist IPC, la ricerca multi-disco pc_search, il rollback di selfdev, il gateway concorrente e il supporto multi-monitor. Sono in corso conoscenza operativa persistente, telemetria leggera e ottimizzazione della velocità. Le modifiche sperimentali restano in copia isolata con backup e verifica.",
    tags: ['recenti', 'correzioni', 'v3.1.1', 'memoria', 'agenda', 'note', 'sicurezza', 'pc_search', 'selfdev', 'telemetry', 'conoscenza'],
    source: 'seed',
    trust: 'verified',
    date: SEED_DATE,
    updatedAt: '2026-12-24T00:00:00.000Z',
    version: 1
  },
  {
    id: 'limiti',
    title: 'Limiti noti e dipendenze',
    area: 'limiti',
    text:
      "Il modello locale dipende da Ollama e dal modello installato; i provider cloud dipendono dalle chiavi configurate e dalle quote disponibili. I controlli su file e dischi sono specifici di Windows. Plugin e server MCP ereditano i privilegi dell'utente e non vanno considerati una sandbox di sicurezza. Non esiste una diagnosi completa automatica di ogni richiesta: lo stato e i limiti vengono riportati solo quando osservati o verificati.",
    tags: ['limiti', 'dipendenze', 'ollama', 'cloud', 'windows', 'plugin', 'mcp', 'diagnosi'],
    source: 'seed',
    trust: 'verified',
    date: SEED_DATE,
    updatedAt: '2026-12-24T00:00:00.000Z',
    version: 1
  }
]

export class OperationalKnowledge {
  readonly file: string
  private entries: Record<string, KnowledgeEntry> = {}
  private readonly state: () => RuntimeStateInput
  private readonly now: () => number
  private readonly persistDelayMs: number
  private timer?: ReturnType<typeof setTimeout>
  private dirty = false
  private warned = false
  private revision = 0
  private cache = new Map<string, KnowledgeEntry[]>()

  constructor(file: string, options: OperationalKnowledgeOptions = {}) {
    this.file = String(file || '')
    this.state = typeof options.state === 'function' ? options.state : () => ({})
    this.now = typeof options.now === 'function' ? options.now : () => Date.now()
    const delay = Number(options.persistDelayMs)
    this.persistDelayMs =
      Number.isFinite(delay) && delay >= 0 ? Math.floor(delay) : 150
    this.load()
    this.mergeSeed()
    if (this.dirty) this.writeNow()
  }

  private nowMs(): number {
    const value = this.now()
    return typeof value === 'number' && Number.isFinite(value) ? value : Date.now()
  }

  private nowIso(): string {
    return isoFromMs(this.nowMs())
  }

  private nextUpdatedAt(previous?: string): string {
    const nowValue = this.nowMs()
    const previousValue = previous ? Date.parse(previous) : NaN
    if (Number.isFinite(previousValue) && nowValue <= previousValue)
      return isoFromMs(previousValue + 1)
    return isoFromMs(nowValue)
  }

  private load(): void {
    let raw: any
    try {
      raw = JSON.parse(fs.readFileSync(this.file, 'utf8'))
    } catch (error: any) {
      if (error?.code === 'ENOENT') {
        this.entries = {}
        return
      }
      this.backupCorrupt()
      this.entries = {}
      return
    }
    if (
      !raw ||
      typeof raw !== 'object' ||
      Array.isArray(raw) ||
      !raw.entries ||
      typeof raw.entries !== 'object' ||
      Array.isArray(raw.entries)
    ) {
      this.backupCorrupt()
      this.entries = {}
      return
    }
    const loaded: Record<string, KnowledgeEntry> = {}
    for (const value of Object.values(raw.entries)) {
      if (!value || typeof value !== 'object') continue
      const item = value as any
      if (typeof item.id !== 'string' || !ID_RE.test(item.id)) continue
      if (typeof item.title !== 'string' || typeof item.text !== 'string') continue
      loaded[item.id] = {
        id: item.id,
        title: cleanText(item.title, 200) || item.id,
        area: cleanInline(item.area, 60) || 'generale',
        text: cleanText(item.text, 3000),
        tags: sanitizeTags(item.tags),
        source: isSource(item.source) ? item.source : 'runtime',
        trust: isTrust(item.trust) ? item.trust : 'observed',
        date: cleanInline(item.date, 40) || new Date().toISOString().slice(0, 10),
        updatedAt:
          typeof item.updatedAt === 'string' && item.updatedAt
            ? item.updatedAt
            : new Date().toISOString(),
        ...(typeof item.version === 'number' && Number.isFinite(item.version)
          ? { version: item.version }
          : {}),
        ...(typeof item.supersedes === 'string' && item.supersedes
          ? { supersedes: cleanText(item.supersedes, 300) }
          : {}),
        ...(typeof item.notes === 'string' && item.notes
          ? { notes: cleanText(item.notes, 300) }
          : {})
      }
    }
    this.entries = loaded
  }

  private backupCorrupt(): void {
    const backup = `${this.file}.corrupt-${Date.now()}`
    try {
      fs.renameSync(this.file, backup)
    } catch {
      try {
        fs.copyFileSync(this.file, backup)
      } catch {
        // Best effort: i dati originali non vengono eliminati intenzionalmente.
      }
    }
  }

  private mergeSeed(): void {
    let changed = false
    for (const seed of SEED_ENTRIES) {
      const existing = this.entries[seed.id]
      if (!existing) {
        this.entries[seed.id] = cloneEntry(seed)
        changed = true
        continue
      }
      if (
        existing.source === 'seed' &&
        existing.trust !== 'obsolete' &&
        (existing.version || 0) < (seed.version || 1)
      ) {
        this.entries[seed.id] = cloneEntry(seed)
        changed = true
      }
    }
    if (changed) {
      this.dirty = true
      this.cache.clear()
      this.revision++
    }
  }

  private touch(): void {
    this.cache.clear()
    this.revision++
    this.dirty = true
  }

  private schedulePersist(): void {
    if (this.timer) return
    this.timer = setTimeout(() => {
      this.timer = undefined
      if (this.dirty) this.writeNow()
    }, this.persistDelayMs)
    ;(this.timer as any).unref?.()
  }

  private writeNow(): boolean {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true })
      const payload = {
        version: FILE_VERSION,
        updatedAt: this.nowIso(),
        seedVersion: SEED_VERSION,
        entries: this.entries
      }
      const temp = `${this.file}.tmp-${process.pid}`
      fs.writeFileSync(temp, JSON.stringify(payload))
      fs.renameSync(temp, this.file)
      this.dirty = false
      return true
    } catch {
      if (!this.warned) {
        this.warned = true
        console.warn('Salvataggio conoscenza operativa non riuscito.')
      }
      return false
    }
  }

  flush(): void {
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = undefined
    }
    if (this.dirty) this.writeNow()
  }

  get(id: string): KnowledgeEntry | undefined {
    const entry = this.entries[String(id)]
    return entry ? cloneEntry(entry) : undefined
  }

  stats(): {
    entries: number
    byTrust: Record<string, number>
    bySource: Record<string, number>
    updatedAt: string
    revision: number
    file: string
    seedVersion: number
  } {
    const list = Object.values(this.entries)
    const byTrust: Record<string, number> = {}
    const bySource: Record<string, number> = {}
    for (const entry of list) {
      byTrust[entry.trust] = (byTrust[entry.trust] || 0) + 1
      bySource[entry.source] = (bySource[entry.source] || 0) + 1
    }
    return {
      entries: list.length,
      byTrust,
      bySource,
      updatedAt: this.nowIso(),
      revision: this.revision,
      file: this.file,
      seedVersion: SEED_VERSION
    }
  }

  search(query: string, options: { limit?: number; area?: string; minScore?: number } = {}): KnowledgeEntry[] {
    const normalizedQuery = normalize(query)
    const queryTokens = [
      ...new Set(
        tokenize(query).filter(
          (token) => !STOPWORDS.has(token) && token.length > 1 && !/^\d+$/.test(token)
        )
      )
    ]
    if (!queryTokens.length) return []
    const requestedLimit = Math.floor(Number(options.limit) || 4)
    const limit = Math.max(1, Math.min(8, requestedLimit))
    const minScore = Number.isFinite(Number(options.minScore)) ? Number(options.minScore) : 0
    const area = options.area !== undefined && options.area !== null ? normalize(options.area).trim() : ''
    const key = `${normalizedQuery}|${area}|${limit}|${minScore}|${this.revision}`
    const cached = this.cache.get(key)
    if (cached) return cached.map(cloneEntry)

    const scored: Array<{ entry: KnowledgeEntry; score: number }> = []
    for (const entry of Object.values(this.entries)) {
      if (entry.trust === 'obsolete') continue
      if (area && normalize(entry.area).trim() !== area) continue
      const titleTokens = new Set(tokenize(entry.title))
      const tagTokens = new Set(entry.tags.flatMap((tag) => tokenize(tag)))
      const areaTokens = new Set(tokenize(entry.area))
      const textTokens = new Set(tokenize(entry.text))
      const allTokens = new Set([
        ...titleTokens,
        ...tagTokens,
        ...areaTokens,
        ...textTokens
      ])
      let score = 0
      for (const token of queryTokens) {
        let exact = false
        if (titleTokens.has(token)) {
          score += 3
          exact = true
        }
        if (tagTokens.has(token)) {
          score += 2
          exact = true
        }
        if (areaTokens.has(token)) {
          score += 1.5
          exact = true
        }
        if (textTokens.has(token)) {
          score += 1
          exact = true
        }
        if (!exact && token.length >= 4) {
          for (const candidate of allTokens) {
            if (candidate.startsWith(token)) {
              score += 0.5
              break
            }
          }
        }
      }
      const idNorm = normalize(entry.id)
      const idParts = idNorm.split(/[^a-z0-9]+/).filter(Boolean)
      const idHit =
        queryTokens.includes(idNorm) ||
        (idParts.length > 1 && idParts.every((part) => queryTokens.includes(part)))
      if (idHit) score += 4
      const titleKeywords = [...titleTokens].filter((token) => !STOPWORDS.has(token))
      if (titleKeywords.length && titleKeywords.every((token) => queryTokens.includes(token)))
        score += 2
      if (score > 0 && score >= minScore) scored.push({ entry, score })
    }
    scored.sort(
      (a, b) =>
        b.score - a.score ||
        String(b.entry.updatedAt || '').localeCompare(String(a.entry.updatedAt || ''))
    )
    const results = scored.slice(0, limit).map((item) => cloneEntry(item.entry))
    this.cache.set(key, results)
    if (this.cache.size > 32) {
      const oldest = this.cache.keys().next().value
      if (oldest !== undefined) this.cache.delete(oldest)
    }
    return results.map(cloneEntry)
  }

  private readState(): RuntimeStateInput {
    try {
      const value = this.state()
      return value && typeof value === 'object' ? value : {}
    } catch {
      return {}
    }
  }

  private snapshotFrom(
    state: RuntimeStateInput,
    availableTools?: RuntimeToolInput[]
  ): OperationalSnapshot {
    const status =
      state.status && typeof state.status === 'object' ? (state.status as any) : {}
    const routing =
      state.routing && typeof state.routing === 'object' ? state.routing : {}
    const asString = (value: unknown, max = 120): string =>
      typeof value === 'string' ? cleanInline(value, max) : ''
    const stringish = (value: unknown, max = 120): string => {
      if (typeof value === 'string') return cleanInline(value, max)
      if (Array.isArray(value))
        return value
          .filter((item) => typeof item === 'string')
          .map((item) => cleanInline(item, 60))
          .filter(Boolean)
          .join(', ')
          .slice(0, max)
      return ''
    }

    const model = asString(routing.model) || asString(status.model) || null
    const provider = asString(routing.provider) || asString(status.provider) || null
    const statusRouting = status.routing
    const mode =
      asString(routing.mode) ||
      (typeof statusRouting === 'string'
        ? cleanInline(statusRouting, 60)
        : statusRouting && typeof statusRouting === 'object'
          ? asString(statusRouting.mode, 60)
          : '') ||
      null
    const fallback =
      asString((routing as any).fallback) ||
      stringish((status as any).fallback) ||
      (statusRouting && typeof statusRouting === 'object'
        ? asString((statusRouting as any).fallback)
        : '') ||
      ''
    const ready = typeof status.ready === 'boolean' ? status.ready : false
    const models: string[] = []
    if (Array.isArray(status.models)) {
      for (const item of status.models) {
        const id =
          typeof item === 'string'
            ? cleanInline(item, 80)
            : item && typeof item === 'object'
              ? cleanInline((item as any).id ?? (item as any).name, 80)
              : ''
        if (id) models.push(id)
      }
    }
    const rawTools = availableTools !== undefined ? availableTools : state.tools
    const tools: string[] = []
    if (Array.isArray(rawTools)) {
      const seen = new Set<string>()
      for (const item of rawTools) {
        const name =
          typeof item === 'string'
            ? cleanInline(item, 80)
            : item && typeof item === 'object'
              ? cleanInline((item as any).name, 80)
              : ''
        if (!name || seen.has(name)) continue
        seen.add(name)
        tools.push(name)
      }
    }
    const operationsInProgress: Array<{ tool: string; status: string; startedAt?: number }> = []
    if (Array.isArray(state.operations)) {
      for (const op of state.operations) {
        if (!op || typeof op !== 'object') continue
        const statusKey = normalize((op as any).status).trim()
        const finished = (op as any).finishedAt
        const stillRunning =
          !COMPLETED_OPERATIONS.has(statusKey) || finished === undefined || finished === null
        if (!stillRunning) continue
        const toolName = cleanInline((op as any).tool, 80)
        const statusLabel = cleanInline((op as any).status, 40)
        if (!toolName && !statusLabel) continue
        const startedAt = (op as any).startedAt
        operationsInProgress.push({
          tool: toolName,
          status: statusLabel,
          ...(typeof startedAt === 'number' && Number.isFinite(startedAt)
            ? { startedAt }
            : {})
        })
      }
    }
    const recentErrors: string[] = []
    if (Array.isArray(state.recentErrors)) {
      for (const item of state.recentErrors) {
        const message =
          typeof item === 'string'
            ? item
            : item && typeof item === 'object'
              ? (item as any).message
              : ''
        const cleaned = cleanInline(message, 180)
        if (cleaned) recentErrors.push(cleaned)
      }
    }
    const providers: RuntimeProviderSnapshot[] = []
    if (Array.isArray(state.providers)) {
      for (const item of state.providers) {
        if (!item || typeof item !== 'object') continue
        const id = cleanInline((item as any).id, 80)
        const name = cleanInline((item as any).name, 80)
        const providerModel = cleanInline((item as any).model, 80)
        if (!id && !name && !providerModel) continue
        providers.push({
          id,
          name,
          model: providerModel,
          enabled: (item as any).enabled === true,
          hasKey: (item as any).hasKey === true
        })
      }
    }
    return {
      ready,
      model,
      provider,
      mode,
      models,
      fallback,
      tools,
      toolsCount: tools.length,
      operationsInProgress,
      recentErrors: recentErrors.slice(-5),
      providers,
      updatedAt: this.nowIso()
    }
  }

  snapshot(availableTools?: RuntimeToolInput[]): OperationalSnapshot {
    return this.snapshotFrom(this.readState(), availableTools)
  }

  private runtimeLine(
    snap: OperationalSnapshot,
    state: RuntimeStateInput,
    isSelf: boolean
  ): string {
    const parts: string[] = []
    if (snap.model) parts.push(`modello=${snap.model}`)
    if (snap.provider) parts.push(`provider=${snap.provider}`)
    if (snap.mode) parts.push(`modalità=${snap.mode}`)
    const status = state.status && typeof state.status === 'object' ? state.status : undefined
    if (status && typeof (status as any).ready === 'boolean')
      parts.push(`pronto=${snap.ready ? 'sì' : 'no'}`)
    if (snap.fallback) parts.push(`fallback=${snap.fallback}`)
    if (snap.models.length) parts.push(`modelli=${snap.models.join(', ')}`)
    if (snap.providers.length) {
      const list = snap.providers
        .slice(0, 8)
        .map(
          (item) =>
            `${item.id || item.name || '?'}${item.enabled ? '(attivo)' : ''}${item.hasKey ? '(chiave)' : ''}`
        )
        .join(', ')
      parts.push(
        `provider configurati=${snap.providers.length} (${list}${snap.providers.length > 8 ? ', ...' : ''})`
      )
    }
    if (snap.toolsCount) {
      const list = snap.tools.slice(0, 12).join(', ')
      parts.push(
        `strumenti disponibili=${snap.toolsCount} (${list}${snap.toolsCount > 12 ? ', ...' : ''})`
      )
    }
    if (snap.operationsInProgress.length) {
      const list = snap.operationsInProgress
        .slice(0, 5)
        .map((item) => `${item.tool}:${item.status}`)
        .join(', ')
      parts.push(
        `operazioni in corso=${snap.operationsInProgress.length} (${list}${snap.operationsInProgress.length > 5 ? ', ...' : ''})`
      )
    }
    if (snap.recentErrors.length)
      parts.push(`errori recenti=${snap.recentErrors.join(' | ')}`)
    if (!parts.length)
      return isSelf ? 'Stato runtime effettivo: nessun dato runtime disponibile.' : ''
    return `Stato runtime effettivo: ${parts.join('; ')}.`
  }

  contextFor(
    query: string,
    options: {
      limit?: number
      maxChars?: number
      tools?: RuntimeToolInput[]
    } = {}
  ): string {
    const normalized = normalize(query)
    const isSelf = SELF_QUERY_RE.test(normalized)
    const requestedChars = Math.floor(Number(options.maxChars) || 1200)
    const maxChars = Math.max(1, Math.min(2000, requestedChars))
    const limit = Math.max(1, Math.min(8, Math.floor(Number(options.limit) || 4)))
    const entries = this.search(query, { limit, minScore: isSelf ? 0 : 3.5 })
    if (!entries.length && !isSelf) return ''
    const state = this.readState()
    const snap = this.snapshotFrom(
      state,
      options.tools !== undefined && options.tools !== null ? options.tools : state.tools
    )
    const hasActual =
      !!snap.model ||
      !!snap.provider ||
      !!snap.mode ||
      snap.ready ||
      !!snap.fallback ||
      snap.models.length > 0 ||
      snap.toolsCount > 0 ||
      snap.operationsInProgress.length > 0 ||
      snap.recentErrors.length > 0 ||
      snap.providers.length > 0
    const runtime = isSelf || hasActual ? this.runtimeLine(snap, state, isSelf) : ''
    const lines: string[] = [HEADER]
    const budget = maxChars - HEADER.length - 1 - (runtime ? runtime.length + 1 : 0)
    let used = 0
    for (const entry of entries) {
      const line = `- [${cleanInline(entry.area, 60)} | ${trustLabel(entry.trust)} | ${cleanInline(entry.date, 40)} | ${entry.source}] ${cleanInline(entry.title, 160)}: ${cleanInline(entry.text, 4000)}`
      const clipped = truncate(line, 500)
      if (used + clipped.length + 1 > budget) {
        const remaining = budget - used - 1
        if (remaining > 60) lines.push(clipped.slice(0, remaining))
        break
      }
      lines.push(clipped)
      used += clipped.length + 1
    }
    if (runtime) lines.push(runtime)
    return lines.join('\n').slice(0, maxChars)
  }

  private updateManaged(
    id: string,
    fields: {
      title: string
      area: string
      text: string
      tags: string[]
      source: KnowledgeSource
      trust: KnowledgeTrust
    }
  ): boolean {
    const existing = this.entries[id]
    if (existing && existing.trust === 'obsolete') return false
    const text = cleanText(fields.text, 3000)
    if (
      existing &&
      existing.text === text &&
      existing.title === fields.title &&
      existing.area === fields.area &&
      existing.source === fields.source &&
      existing.trust === fields.trust
    )
      return false
    this.upsert({ id, ...fields, text })
    return true
  }

  recordRuntime(input: RuntimeStateInput = {}): void {
    const base = this.readState()
    const merged: RuntimeStateInput = { ...base, ...(input || {}) }
    const snap = this.snapshotFrom(merged, merged.tools)
    const status =
      merged.status && typeof merged.status === 'object' ? (merged.status as any) : undefined

    const stateParts: string[] = []
    if (snap.model) stateParts.push(`modello=${snap.model}`)
    if (snap.provider) stateParts.push(`provider=${snap.provider}`)
    if (snap.mode) stateParts.push(`modalità=${snap.mode}`)
    if (status && typeof status.ready === 'boolean')
      stateParts.push(`pronto=${snap.ready ? 'sì' : 'no'}`)
    if (snap.fallback) stateParts.push(`fallback=${snap.fallback}`)
    if (snap.models.length)
      stateParts.push(`modelli alternativi=${snap.models.slice(0, 12).join(', ')}`)
    if (snap.providers.length) {
      const list = snap.providers
        .slice(0, 8)
        .map(
          (item) =>
            `${cleanInline(item.id || item.name || '?', 60)}:${item.enabled ? 'attivo' : 'disattivo'}${item.hasKey ? ':chiave' : ''}`
        )
        .join(', ')
      stateParts.push(
        `provider configurati=${snap.providers.length} (${list}${snap.providers.length > 8 ? ', ...' : ''})`
      )
    }
    if (snap.toolsCount) stateParts.push(`strumenti=${snap.toolsCount}`)
    if (snap.operationsInProgress.length) {
      const list = snap.operationsInProgress
        .slice(0, 5)
        .map((item) => `${item.tool}:${item.status}`)
        .join(', ')
      stateParts.push(`operazioni in corso=${snap.operationsInProgress.length} (${list})`)
    }
    if (snap.recentErrors.length) {
      const list = snap.recentErrors
        .slice(-2)
        .map((message) => cleanInline(message, 120))
        .join(' | ')
      stateParts.push(`errori recenti=${snap.recentErrors.length} (${list})`)
    }
    const stateText = stateParts.length
      ? stateParts.join('; ').slice(0, 900)
      : 'Nessun dato runtime disponibile.'
    this.updateManaged('runtime.state', {
      title: 'Stato runtime corrente',
      area: 'runtime',
      text: stateText,
      tags: ['runtime', 'stato', 'runtime-state'],
      source: 'runtime',
      trust: 'observed'
    })

    const toolList = Array.isArray(merged.tools) ? merged.tools : []
    if (toolList.length) {
      const lines = toolList
        .slice(0, 80)
        .map((tool) => {
          if (!tool || typeof tool !== 'object') return ''
          const name = cleanInline((tool as any).name, 60)
          if (!name) return ''
          const bits: string[] = []
          const category = cleanInline((tool as any).category, 40)
          const agent = cleanInline((tool as any).agent, 40)
          const risk = cleanInline((tool as any).risk, 20)
          if (category) bits.push(`categoria ${category}`)
          if (agent) bits.push(`agente ${agent}`)
          if (risk) bits.push(`rischio ${risk}`)
          return `${name}${bits.length ? ` (${bits.join(', ')})` : ''}`
        })
        .filter(Boolean)
      if (lines.length) {
        this.updateManaged('runtime.tools', {
          title: 'Strumenti disponibili nel runtime',
          area: 'strumenti',
          text: `Strumenti disponibili (${lines.length}): ${lines.join('; ')}`,
          tags: ['strumenti', 'tool', 'runtime'],
          source: 'runtime',
          trust: 'observed'
        })
      }
    }

    const operations = Array.isArray(merged.operations) ? merged.operations : []
    const errors = Array.isArray(merged.recentErrors) ? merged.recentErrors : []
    if (operations.length || errors.length) {
      const parts: string[] = []
      if (operations.length) {
        parts.push(`operazioni=${operations.length}`)
        const latest = operations
          .slice(-3)
          .map((op) => {
            if (!op || typeof op !== 'object') return ''
            const name = cleanInline((op as any).tool, 40)
            const statusLabel = cleanInline((op as any).status, 20)
            const duration =
              typeof (op as any).durationMs === 'number' &&
              Number.isFinite((op as any).durationMs)
                ? ` ${Math.round((op as any).durationMs)}ms`
                : ''
            return `${name}:${statusLabel}${duration}`
          })
          .filter(Boolean)
        if (latest.length) parts.push(`ultime=${latest.join(', ')}`)
      }
      if (errors.length) {
        const messages = errors
          .slice(-2)
          .map((item) =>
            typeof item === 'string'
              ? item
              : item && typeof item === 'object'
                ? (item as any).message
                : ''
          )
          .map((message) => cleanInline(message, 120))
          .filter(Boolean)
        if (messages.length)
          parts.push(`errori recenti=${errors.length} (${messages.join(' | ')})`)
      }
      let timestamp = ''
      const lastOp = operations[operations.length - 1]
      if (lastOp && typeof lastOp === 'object') {
        const candidate = (lastOp as any).finishedAt ?? (lastOp as any).startedAt
        if (candidate !== undefined) timestamp = formatTime(candidate)
      }
      if (!timestamp) {
        const lastError = errors[errors.length - 1]
        if (lastError && typeof lastError === 'object' && (lastError as any).at !== undefined)
          timestamp = formatTime((lastError as any).at)
      }
      if (parts.length) {
        const text = `Ultima attività osservata: ${parts.join('; ')}${timestamp ? ` · ${timestamp}` : ''}`.slice(
          0,
          600
        )
        this.updateManaged('runtime.activity', {
          title: 'Ultima attività osservata',
          area: 'runtime',
          text,
          tags: ['attivita', 'runtime'],
          source: 'runtime',
          trust: 'observed'
        })
      }
    }
  }

  observeTool(
    tool: string,
    outcome: { status?: string; durationMs?: number; error?: string } = {}
  ): void {
    const name = cleanInline(tool, 60)
    if (!name) return
    const status =
      cleanInline(outcome?.status, 30) || (outcome?.error ? 'error' : 'ok') || 'ok'
    const duration =
      typeof outcome?.durationMs === 'number' && Number.isFinite(outcome.durationMs)
        ? Math.max(0, Math.round(outcome.durationMs))
        : undefined
    const text = `Ultimo strumento: ${name} · stato ${status}${duration !== undefined ? ` · ${duration} ms` : ''} · ${this.nowIso()}`.slice(
      0,
      600
    )
    this.updateManaged('runtime.activity', {
      title: 'Ultima attività osservata',
      area: 'runtime',
      text,
      tags: ['attivita', 'runtime', 'strumenti'],
      source: 'runtime',
      trust: 'observed'
    })
    if (outcome?.error)
      this.recordError({ kind: 'tool', message: `${name}: ${outcome.error}` })
  }

  recordError(error: { kind?: string; message: string; requestId?: string }): void {
    const message = cleanInline(error?.message, 180).replace(/\|\|/g, '|')
    if (!message) return
    const kind = cleanInline(error?.kind, 40)
    const requestId = cleanInline(error?.requestId, 80)
    const suffix = `${kind ? `${kind}: ` : ''}${message}${requestId ? ` (#${requestId})` : ''}`
    const item = `[${this.nowIso()}] ${suffix}`
    const existing = this.entries['runtime.errors']
    const previous =
      existing && typeof existing.text === 'string' && existing.text
        ? existing.text.split(' || ').filter(Boolean)
        : []
    const last = previous.length ? previous[previous.length - 1] : ''
    const lastSuffix = last.replace(/^\[[^\]]*\]\s*/, '')
    if (lastSuffix === suffix) return
    const list = [...previous, item].slice(-5)
    const text = list.join(' || ').slice(0, 2000)
    this.upsert({
      id: 'runtime.errors',
      title: 'Errori recenti osservati',
      area: 'runtime',
      text,
      tags: ['errori', 'runtime'],
      source: 'runtime',
      trust: 'observed'
    })
  }

  upsert(entry: Partial<KnowledgeEntry> & { id: string; title: string; text: string }): KnowledgeEntry {
    const rawId = String(entry?.id ?? '').trim()
    if (!ID_RE.test(rawId)) throw Error('Identificativo conoscenza non valido: ' + rawId)
    const existing = this.entries[rawId]
    const title = cleanText(entry?.title, 200)
    if (!title) throw Error('Titolo conoscenza richiesto.')
    const text = cleanText(entry?.text, 3000)
    const area = cleanInline(entry?.area, 60) || existing?.area || 'generale'
    const tags = sanitizeTags(entry?.tags !== undefined ? entry.tags : existing?.tags)
    const source: KnowledgeSource = isSource(entry?.source)
      ? entry.source
      : existing?.source || 'runtime'
    const trust: KnowledgeTrust = isTrust(entry?.trust)
      ? entry.trust
      : existing?.trust || 'observed'
    const date = cleanInline(entry?.date, 40) || existing?.date || this.nowIso()
    const updatedAt = this.nextUpdatedAt(existing?.updatedAt)
    const version =
      typeof entry?.version === 'number' && Number.isFinite(entry.version)
        ? entry.version
        : existing?.version
    const supersedesRaw =
      entry?.supersedes !== undefined ? entry.supersedes : existing?.supersedes
    const notesRaw = entry?.notes !== undefined ? entry.notes : existing?.notes
    const supersedes =
      supersedesRaw !== undefined && supersedesRaw !== null && String(supersedesRaw).trim()
        ? cleanText(String(supersedesRaw), 300)
        : undefined
    const notes =
      notesRaw !== undefined && notesRaw !== null && String(notesRaw).trim()
        ? cleanText(String(notesRaw), 300)
        : undefined
    const stored: KnowledgeEntry = {
      id: rawId,
      title,
      area,
      text,
      tags,
      source,
      trust,
      date,
      updatedAt,
      ...(version !== undefined ? { version } : {}),
      ...(supersedes ? { supersedes } : {}),
      ...(notes ? { notes } : {})
    }
    this.entries[rawId] = stored
    this.touch()
    this.schedulePersist()
    return cloneEntry(stored)
  }

  markObsolete(id: string, reason?: string): boolean {
    const entry = this.entries[String(id ?? '')]
    if (!entry) return false
    const notes =
      reason !== undefined ? cleanText(reason, 300) : entry.notes
    const updated: KnowledgeEntry = {
      ...entry,
      trust: 'obsolete',
      updatedAt: this.nextUpdatedAt(entry.updatedAt),
      ...(notes !== undefined ? { notes } : {})
    }
    this.entries[entry.id] = updated
    this.touch()
    this.schedulePersist()
    return true
  }

  register(registry: ToolRegistry): void {
    registry.register({
      name: 'system_knowledge',
      description:
        'Consulta la conoscenza operativa interna di IRIS (architettura, moduli, memoria, strumenti, stato runtime) e lo stato effettivo del motore. Sola lettura.',
      category: 'system',
      agent: 'Assistant',
      risk: 'read',
      timeoutMs: 10000,
      params: {
        action: {
          type: 'string',
          description: 'Azione: status, search o module',
          required: true,
          enum: ['status', 'search', 'module']
        },
        query: {
          type: 'string',
          description: 'Testo o nome modulo da cercare',
          minLength: 1,
          maxLength: 240
        },
        area: {
          type: 'string',
          description: 'Area opzionale (es. memoria, strumenti, sicurezza)',
          maxLength: 60
        }
      },
      run: async (args: any) => {
        const action = typeof args?.action === 'string' ? args.action : ''
        if (action === 'status') {
          return { verified: true, snapshot: this.snapshot(), stats: this.stats() }
        }
        if (action !== 'search' && action !== 'module')
          throw Error('Azione non valida.')
        const query = typeof args?.query === 'string' ? args.query.trim() : ''
        if (!query) throw Error('Query richiesta.')
        const area =
          typeof args?.area === 'string' && args.area.trim()
            ? args.area.trim()
            : undefined
        const results = this.search(query, {
          area,
          limit: action === 'module' ? 3 : 5
        }).map((entry) => ({
          id: entry.id,
          title: entry.title,
          area: entry.area,
          text: truncate(entry.text, 600),
          tags: [...entry.tags],
          source: entry.source,
          trust: entry.trust,
          date: entry.date,
          updatedAt: entry.updatedAt,
          ...(entry.version !== undefined ? { version: entry.version } : {})
        }))
        return { verified: true, query, results }
      }
    })
  }
}
