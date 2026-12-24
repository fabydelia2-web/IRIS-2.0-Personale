import fs from 'node:fs'
import path from 'node:path'
import { randomBytes } from 'node:crypto'

export type TelemetryPhaseKind =
  | 'provider'
  | 'tool'
  | 'context'
  | 'memory'
  | 'selection'
  | 'prep'
  | 'other'

export type TelemetryPhase = {
  kind: TelemetryPhaseKind
  name: string
  startedAt: number
  endedAt?: number
  durationMs?: number
  firstTokenAt?: number
  ok?: boolean
  error?: string
  provider?: string
  model?: string
  role?: string
  attempt?: number
  fallback?: boolean
  retry?: boolean
  metrics?: Record<string, number>
}

export type TelemetryEventKind =
  | 'route'
  | 'provider_start'
  | 'provider_end'
  | 'fallback'
  | 'retry'
  | 'error'
  | 'approval'

export type TelemetryEvent = {
  at: number
  kind: TelemetryEventKind
  provider?: string
  model?: string
  role?: string
  detail?: string
}

export type TelemetryRecord = {
  id: string
  startedAt: number
  finishedAt?: number
  status: 'running' | 'ok' | 'error' | 'cancelled' | 'approval'
  provider?: string
  model?: string
  mode?: string
  firstVisibleAt?: number
  ttftMs?: number | null
  generationMs?: number
  providerMs?: number
  toolMs?: number
  contextMs?: number
  memoryMs?: number
  selectionMs?: number
  prepMs?: number
  totalMs?: number
  modelCalls?: number
  cycles?: number
  toolCalls?: number
  phases: TelemetryPhase[]
  events: TelemetryEvent[]
  error?: string
  meta?: Record<string, unknown>
}

export type TelemetryOptions = {
  limit?: number
  clock?: () => number
  file?: string
}

const round1 = (value: number): number => Math.round(value * 10) / 10
const truncate = (value: unknown, max: number): string => String(value ?? '').slice(0, max)
const cloneRecord = (record: TelemetryRecord): TelemetryRecord =>
  JSON.parse(JSON.stringify(record)) as TelemetryRecord

export class Telemetry {
  private readonly limit: number
  private readonly clock: () => number
  private file?: string
  private loadedFile?: string
  private completed: TelemetryRecord[] = []
  private timer?: ReturnType<typeof setTimeout>
  private warned = false

  constructor(options: TelemetryOptions = {}) {
    const requested = Number(options.limit)
    this.limit = Number.isFinite(requested) && requested > 0 ? Math.floor(requested) : 40
    this.clock = typeof options.clock === 'function' ? options.clock : () => Date.now()
    if (typeof options.file === 'string' && options.file.trim()) this.file = options.file
    if (this.file) this.load()
  }

  configureFile(file: string): void {
    const next = typeof file === 'string' && file.trim() ? file : undefined
    if (next === this.file && this.loadedFile === next) return
    this.file = next
    this.load()
  }

  private load(): void {
    if (!this.file || this.loadedFile === this.file) return
    this.loadedFile = this.file
    try {
      if (!fs.existsSync(this.file)) return
      const parsed = JSON.parse(fs.readFileSync(this.file, 'utf8'))
      const raw = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.records) ? parsed.records : []
      const valid = raw
        .filter(
          (record: any) =>
            record &&
            typeof record === 'object' &&
            typeof record.id === 'string' &&
            typeof record.startedAt === 'number' &&
            Array.isArray(record.phases) &&
            Array.isArray(record.events)
        )
        .map((record: any) => record as TelemetryRecord)
      this.completed = valid.slice(-this.limit)
    } catch {
      try {
        if (fs.existsSync(this.file)) fs.renameSync(this.file, `${this.file}.corrupt-${Date.now()}`)
      } catch {}
      this.completed = []
      console.warn('Telemetria precedente illeggibile: salvata copia e ricominciato il registro.')
    }
  }

  begin(meta?: Record<string, unknown>, id?: string, startedAt?: number): TelemetryRecord {
    const at =
      typeof startedAt === 'number' && Number.isFinite(startedAt) ? startedAt : this.clock()
    const recordId =
      typeof id === 'string' && id.trim()
        ? id
        : `req-${at}-${randomBytes(4).toString('hex')}`
    const record: TelemetryRecord = {
      id: recordId,
      startedAt: at,
      status: 'running',
      cycles: 0,
      phases: [],
      events: [],
      ...(meta && typeof meta === 'object' ? { meta: { ...meta } } : {})
    }
    return record
  }

  markVisible(record: TelemetryRecord): void {
    if (!record) return
    if (record.firstVisibleAt === undefined) record.firstVisibleAt = this.clock()
  }

  phaseStart(record: TelemetryRecord, kind: TelemetryPhaseKind, name: string): TelemetryPhase {
    const phase: TelemetryPhase = {
      kind,
      name: String(name || kind),
      startedAt: this.clock()
    }
    record.phases.push(phase)
    return phase
  }

  addPhase(record: TelemetryRecord, phase: TelemetryPhase): void {
    if (!record || !phase) return
    if (!Array.isArray(record.phases)) record.phases = []
    if (phase.durationMs === undefined && phase.endedAt !== undefined) {
      phase.durationMs = round1(Math.max(0, phase.endedAt - phase.startedAt))
    } else if (phase.durationMs !== undefined && phase.endedAt === undefined) {
      phase.endedAt = phase.startedAt + phase.durationMs
    }
    record.phases.push(phase)
  }

  phaseEnd(
    record: TelemetryRecord,
    phase: TelemetryPhase,
    outcome: { ok?: boolean; error?: string } = {}
  ): void {
    if (!phase) return
    const now = this.clock()
    phase.endedAt = now
    phase.durationMs = round1(Math.max(0, now - phase.startedAt))
    phase.ok = outcome.ok !== false
    if (outcome.error !== undefined) phase.error = truncate(outcome.error, 200)
  }

  providerStart(record: TelemetryRecord, name = 'provider'): TelemetryPhase {
    return this.phaseStart(record, 'provider', name)
  }

  providerFirstToken(record: TelemetryRecord, phase: TelemetryPhase): void {
    if (!phase) return
    if (phase.firstTokenAt === undefined) phase.firstTokenAt = this.clock()
  }

  providerEnd(
    record: TelemetryRecord,
    phase: TelemetryPhase,
    outcome: { ok?: boolean; error?: string } = {}
  ): void {
    this.phaseEnd(record, phase, outcome)
  }

  toolStart(record: TelemetryRecord, name: string): TelemetryPhase {
    return this.phaseStart(record, 'tool', name)
  }

  toolEnd(
    record: TelemetryRecord,
    phase: TelemetryPhase,
    outcome: { ok?: boolean; error?: string } = {}
  ): void {
    this.phaseEnd(record, phase, outcome)
  }

  cycle(record: TelemetryRecord): void {
    if (!record) return
    record.cycles = (Number(record.cycles) || 0) + 1
  }

  setRouting(
    record: TelemetryRecord,
    routing: { provider?: string; model?: string; mode?: string }
  ): void {
    if (!record || !routing) return
    if (typeof routing.provider === 'string' && routing.provider) record.provider = routing.provider
    if (typeof routing.model === 'string' && routing.model) record.model = routing.model
    if (typeof routing.mode === 'string' && routing.mode) record.mode = routing.mode
  }

  event(
    record: TelemetryRecord,
    event: Omit<TelemetryEvent, 'at'> & { at?: number }
  ): void {
    if (!record || !event) return
    if (!Array.isArray(record.events)) record.events = []
    const at =
      typeof event.at === 'number' && Number.isFinite(event.at) ? event.at : this.clock()
    const stored: TelemetryEvent = { ...event, at }
    if (stored.detail !== undefined) stored.detail = truncate(stored.detail, 200)
    record.events.push(stored)
    if (record.events.length > 200) record.events.splice(0, record.events.length - 200)
  }

  end(
    record: TelemetryRecord,
    outcome: { status?: TelemetryRecord['status']; error?: string } = {}
  ): TelemetryRecord {
    if (record.finishedAt !== undefined) return cloneRecord(record)
    const now = this.clock()
    record.finishedAt = now
    record.status = outcome.status || 'ok'
    if (outcome.error !== undefined) record.error = truncate(outcome.error, 200)
    if (!Array.isArray(record.phases)) record.phases = []
    if (!Array.isArray(record.events)) record.events = []

    const durationOf = (phase: TelemetryPhase): number => {
      if (typeof phase.durationMs === 'number' && Number.isFinite(phase.durationMs))
        return phase.durationMs
      const ended = phase.endedAt !== undefined ? phase.endedAt : now
      return Math.max(0, ended - phase.startedAt)
    }
    const sumKind = (kind: TelemetryPhaseKind): number =>
      round1(
        record.phases
          .filter((phase) => phase.kind === kind)
          .reduce((sum, phase) => sum + durationOf(phase), 0)
      )

    const providerPhases = record.phases.filter((phase) => phase.kind === 'provider')
    const toolPhases = record.phases.filter((phase) => phase.kind === 'tool')
    let generation = 0
    for (const phase of providerPhases) {
      if (phase.firstTokenAt === undefined) continue
      const ended = phase.endedAt !== undefined ? phase.endedAt : now
      generation += Math.max(0, ended - phase.firstTokenAt)
    }

    record.ttftMs =
      record.firstVisibleAt !== undefined
        ? round1(Math.max(0, record.firstVisibleAt - record.startedAt))
        : null
    record.providerMs = sumKind('provider')
    record.generationMs = round1(generation)
    record.toolMs = sumKind('tool')
    record.contextMs = sumKind('context')
    record.memoryMs = sumKind('memory')
    record.selectionMs = sumKind('selection')
    record.prepMs = sumKind('prep')
    record.totalMs = round1(Math.max(0, now - record.startedAt))
    record.modelCalls = providerPhases.length
    record.toolCalls = toolPhases.length
    record.cycles = Number(record.cycles) || 0

    this.completed.push(record)
    if (this.completed.length > this.limit)
      this.completed.splice(0, this.completed.length - this.limit)
    this.scheduleWrite()
    return cloneRecord(record)
  }

  reopen(record: TelemetryRecord): void {
    if (!record) return
    const index = this.completed.indexOf(record)
    if (index >= 0) this.completed.splice(index, 1)
    delete record.finishedAt
    record.status = 'running'
  }

  recent(): TelemetryRecord[] {
    return this.completed.slice(-this.limit).map(cloneRecord)
  }

  get(id: string): TelemetryRecord | undefined {
    const found = this.completed.find((record) => record.id === id)
    return found ? cloneRecord(found) : undefined
  }

  last(): TelemetryRecord | undefined {
    const found = this.completed[this.completed.length - 1]
    return found ? cloneRecord(found) : undefined
  }

  errors(): Array<{
    id: string
    error: string
    provider?: string
    model?: string
    finishedAt?: number
  }> {
    return this.completed
      .filter((record) => record.status === 'error' || !!record.error)
      .slice(-10)
      .map((record) => ({
        id: record.id,
        error: record.error || 'Errore',
        ...(record.provider ? { provider: record.provider } : {}),
        ...(record.model ? { model: record.model } : {}),
        ...(record.finishedAt !== undefined ? { finishedAt: record.finishedAt } : {})
      }))
  }

  flush(): void {
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = undefined
    }
    this.writeNow()
  }

  private scheduleWrite(): void {
    if (!this.file || this.timer) return
    this.timer = setTimeout(() => {
      this.timer = undefined
      this.writeNow()
    }, 80)
    ;(this.timer as any).unref?.()
  }

  private writeNow(): void {
    if (!this.file) return
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true })
      const payload = {
        version: 1,
        updatedAt: new Date().toISOString(),
        records: this.completed.slice(-20).map(cloneRecord)
      }
      const temp = `${this.file}.tmp-${process.pid}`
      fs.writeFileSync(temp, JSON.stringify(payload))
      fs.renameSync(temp, this.file)
    } catch {
      if (!this.warned) {
        this.warned = true
        console.warn('Salvataggio telemetria non riuscito.')
      }
    }
  }
}

export const telemetry = new Telemetry()
