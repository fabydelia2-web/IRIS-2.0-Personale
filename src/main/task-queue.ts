// Persistent, priority queue shared by the local agents. No Electron imports: unit-testable.
import path from 'node:path'
import { randomUUID } from 'node:crypto'

export type TaskStatus =
  | 'queued'
  | 'running'
  | 'paused'
  | 'completed'
  | 'cancelled'
  | 'error'
  | 'interrupted'
export type TaskPriority = 0 | 1 | 2

export interface QueueTask {
  id: string
  kind: string
  role: string
  prompt: string
  priority: TaskPriority
  status: TaskStatus
  running: boolean
  progress: string
  result?: string
  resultMeta?: { evidence: Array<{ kind: 'known' | 'inferred' | 'verified'; statement: string; source: string }>; agent: string; completedAt: number }
  output?: string
  error?: string
  dependsOn?: string[]
  pendingApproval?: string
  createdAt: number
  updatedAt: number
  startedAt?: number
  finishedAt?: number
  [key: string]: any
}

export interface TaskInput {
  kind: string
  role?: string
  prompt: string
  priority?: TaskPriority
  dependsOn?: string[]
  [key: string]: any
}

export interface RunnerResult {
  answer: string
  resultMeta?: QueueTask['resultMeta']
  appendix?: string
  output?: string
  /** runner asks to park the task (e.g. waiting for a user authorization) */
  paused?: boolean
  progress?: string
  pendingApproval?: string
}

export interface QueueOptions {
  runner: (task: QueueTask, signal: AbortSignal, progress: (text: string) => void) => Promise<RunnerResult>
  concurrency?: number | (() => number)
  persist?: (tasks: QueueTask[]) => void
  onChange?: (tasks: QueueTask[]) => void
  maxHistory?: number
  initial?: QueueTask[]
  now?: () => number
  id?: () => string
}

const FINISHED = new Set<TaskStatus>(['completed', 'cancelled', 'error', 'interrupted'])
const FAILED_DEPENDENCY = new Set<TaskStatus>(['error', 'cancelled', 'interrupted'])
const priority = (value: any): TaskPriority =>
  value === 0 || value === 'high' ? 0 : value === 2 || value === 'low' ? 2 : 1

export class TaskQueue {
  tasks: QueueTask[] = []
  private active = new Map<string, { ctrl: AbortController; mode: 'run' | 'pause' | 'cancel' }>()
  private now: () => number
  private newId: () => string
  private scheduling = false
  private again = false
  readonly maxHistory: number

  constructor(private opts: QueueOptions) {
    this.now = opts.now || (() => Date.now())
    this.newId = opts.id || (() => randomUUID())
    this.maxHistory = opts.maxHistory || 40
    const now = this.now()
    for (const raw of opts.initial || []) {
      if (!raw || typeof raw !== 'object' || !raw.id || !raw.prompt) continue
      if (raw.status === 'completed') {
        // keep completed history but never re-run it
        this.tasks.push({ ...raw, pendingApproval: undefined, running: false, status: 'completed' })
        continue
      }
      const task: QueueTask = {
        ...raw,
        kind: String(raw.kind || 'write'),
        role: String(raw.role || raw.kind || 'Agente'),
        prompt: String(raw.prompt).slice(0, 3200),
        priority: priority(raw.priority),
        status: FINISHED.has(raw.status) ? raw.status : 'interrupted',
        running: false,
        progress: FINISHED.has(raw.status)
          ? String(raw.progress || '')
          : 'Interrotta alla chiusura. Premi Riprova per riavviarla.',
        createdAt: Number(raw.createdAt) || now,
        updatedAt: Number(raw.updatedAt) || now
      }
      delete task.pendingApproval
      if (task.status === 'interrupted') {
        task.error = 'Applicazione chiusa durante l’esecuzione.'
        task.finishedAt = task.finishedAt || now
      }
      this.tasks.push(task)
    }
    // Break dependency cycles present in persisted/corrupted queue data before scheduling.
    const visiting = new Set<string>(), visited = new Set<string>(), cyclic = new Set<string>()
    const visit = (id: string, stack: string[]) => {
      if (visiting.has(id)) { const at = stack.indexOf(id); for (const item of stack.slice(Math.max(0, at))) cyclic.add(item); return }
      if (visited.has(id)) return
      visiting.add(id)
      const task = this.get(id)
      for (const dep of task?.dependsOn || []) if (this.get(dep)) visit(dep, [...stack, id])
      visiting.delete(id); visited.add(id)
    }
    for (const task of this.tasks) visit(task.id, [])
    for (const id of cyclic) {
      const task = this.get(id)!
      if (task.status !== 'completed' && task.status !== 'cancelled') { task.status = 'error'; task.running = false; task.error = 'Ciclo di dipendenze rilevato; attività non avviata.'; task.progress = task.error; task.finishedAt = now }
    }
    this.prune()
  }
  list() {
    return this.tasks
  }
  get(id: string) {
    return this.tasks.find((x) => x.id === id)
  }
  private limit() {
    const raw = typeof this.opts.concurrency === 'function' ? this.opts.concurrency() : this.opts.concurrency
    return Math.max(1, Math.min(4, Number.isFinite(raw) ? Number(raw) : 3))
  }
  private prune() {
    const required = new Set(this.tasks.filter(x => !FINISHED.has(x.status)).flatMap(x => x.dependsOn || []))
    const finished = this.tasks.filter((x) => FINISHED.has(x.status) && !required.has(x.id))
    if (finished.length <= this.maxHistory) return
    const drop = new Set(finished.slice(this.maxHistory).map((x) => x.id))
    this.tasks = this.tasks.filter((x) => !drop.has(x.id))
  }
  private notify() {
    this.prune()
    try {
      this.opts.onChange?.(this.tasks)
    } catch {}
    try {
      this.opts.persist?.(this.tasks)
    } catch {}
  }
  add(input: TaskInput): QueueTask {
    const now = this.now()
    if (input.dependsOn && (!Array.isArray(input.dependsOn) ||
        input.dependsOn.some(id => typeof id !== 'string' || !id) || new Set(input.dependsOn).size > 8))
      throw Error('Dipendenze non valide o superiori al limite di otto.')
    const deps = Array.isArray(input.dependsOn)
      ? [...new Set(input.dependsOn.filter((x) => typeof x === 'string' && x))].slice(0, 8)
      : []
    if (deps.some((id) => !this.get(id))) throw Error('Una dipendenza non esiste nella coda.')
    const extras: Record<string, any> = {}
    for (const k of ['folder', 'file', 'tool', 'args', 'orchestrated', 'context', 'parentId', 'replanCount', 'fingerprint', 'orchestrationId']) if (input[k] !== undefined) extras[k] = input[k]
    const task: QueueTask = {
      id: this.newId(),
      kind: String(input.kind || 'write'),
      role: String(input.role || input.kind || 'Agente').slice(0, 60),
      prompt: String(input.prompt || '').trim().slice(0, 3200),
      priority: priority(input.priority),
      status: 'queued',
      running: false,
      progress: 'In coda',
      dependsOn: deps,
      createdAt: now,
      updatedAt: now,
      ...extras
    }
    if (typeof input.replaceDependency === 'string') {
      for (const downstream of this.tasks) {
        if (downstream.status === 'queued' && downstream.dependsOn?.includes(input.replaceDependency)) {
          downstream.dependsOn = [...new Set(downstream.dependsOn.flatMap((id) => id === input.replaceDependency ? [task.id] : [id]))]
        }
      }
    }
    this.tasks.unshift(task)
    this.notify()
    this.schedule()
    return task
  }
  schedule() {
    if (this.scheduling) {
      this.again = true
      return
    }
    this.scheduling = true
    try {
      let changed = false
      for (;;) {
        if (this.active.size >= this.limit()) break
        const candidates = this.tasks
          .filter((x) => x.status === 'queued')
          .sort((a, b) => a.priority - b.priority || a.createdAt - b.createdAt)
        let picked: QueueTask | null = null
        let failed = false
        for (const task of candidates) {
          let blocked = false,
            failure = ''
          for (const id of task.dependsOn || []) {
            const dep = this.get(id)
            if (!dep) failure = 'Dipendenza non trovata.'
            else if (FAILED_DEPENDENCY.has(dep.status)) failure = 'Dipendenza non completata.'
            else if (dep.status !== 'completed') blocked = true
          }
          if (failure) {
            task.status = 'error'
            task.error = failure
            task.progress = failure
            task.running = false
            task.updatedAt = this.now()
            task.finishedAt = task.updatedAt
            failed = changed = true
            continue
          }
          if (blocked) continue
          // Le attività che dichiarano lo stesso file non possono sovrapporsi.
          const files = (t:QueueTask) => [t.file,t.args?.path,t.args?.destination]
            .filter(value => typeof value === 'string' && value)
            .map(value => path.win32.resolve(value).toLowerCase())
          const targets = files(task)
          if (targets.length && this.tasks.some(t => this.active.has(t.id) &&
              files(t).some(file => targets.includes(file)))) continue
          picked = task
          break
        }
        if (!picked && failed) continue
        if (!picked) break
        this.start(picked)
      }
      if (changed) this.notify()
    } finally {
      this.scheduling = false
      if (this.again) {
        this.again = false
        this.schedule()
      }
    }
  }
  private start(task: QueueTask) {
    const ctrl = new AbortController()
    const entry = { ctrl, mode: 'run' as 'run' | 'pause' | 'cancel' }
    this.active.set(task.id, entry)
    task.status = 'running'
    task.running = true
    delete task.pendingApproval
    task.startedAt = this.now()
    task.updatedAt = task.startedAt
    task.progress = 'Avvio…'
    delete task.error
    this.notify()
    const progress = (text: string) => {
      if (task.status !== 'running' || this.active.get(task.id) !== entry) return
      const next = String(text || '').slice(0, 200)
      if (task.progress === next) return
      task.progress = next
      task.updatedAt = this.now()
      this.notify()
    }
    Promise.resolve()
      .then(() => this.opts.runner(task, ctrl.signal, progress))
      .then((res) => {
        const current = this.active.get(task.id)
        if (current !== entry) return
        if (entry.mode === 'pause') {
          task.status = 'paused'
          task.progress = 'In pausa'
        } else if (entry.mode === 'cancel') {
          task.status = 'cancelled'
          task.progress = 'Annullata'
        } else if (res.paused) {
          task.status = 'paused'
          task.progress = res.progress || 'In attesa di autorizzazione'
          task.pendingApproval = res.pendingApproval
        } else {
          task.status = 'completed'
          task.result = res.answer
          task.resultMeta = res.resultMeta
          if (res.output) task.output = res.output
          task.progress = res.output || 'Completata'
          task.finishedAt = this.now()
        }
      })
      .catch((err) => {
        const current = this.active.get(task.id)
        if (current !== entry) return
        if (entry.mode === 'pause') {
          task.status = 'paused'
          task.progress = 'In pausa'
        } else if (entry.mode === 'cancel') {
          task.status = 'cancelled'
          task.progress = 'Annullata'
        } else {
          task.status = 'error'
          task.error = String(err?.message || err).slice(0, 300)
          task.progress = task.error
          task.finishedAt = this.now()
        }
      })
      .finally(() => {
        const current = this.active.get(task.id)
        if (current !== entry) return
        this.active.delete(task.id)
        task.running = false
        task.updatedAt = this.now()
        this.notify()
        this.schedule()
      })
  }
  pause(id: string) {
    const task = this.require(id)
    if (task.status === 'queued') {
      task.status = 'paused'
      task.progress = 'In pausa'
      task.updatedAt = this.now()
      this.notify()
      return
    }
    if (task.status !== 'running') throw Error('L’attività non è in esecuzione.')
    const entry = this.active.get(id)
    if (!entry) throw Error('Attività non in esecuzione.')
    entry.mode = 'pause'
    task.progress = 'Sospensione…'
    task.updatedAt = this.now()
    entry.ctrl.abort()
    this.notify()
  }
  /** Complete a task parked for authorization once the action has been executed. */
  finishExternal(id: string, result: { answer: string; output?: string; resultMeta?: QueueTask['resultMeta'] }) {
    const task = this.require(id)
    if (task.status !== 'paused') throw Error('L’attività non è in attesa di autorizzazione.')
    task.status = 'completed'
    task.result = result.answer
    task.resultMeta = result.resultMeta
    if (result.output) task.output = result.output
    task.progress = result.output || 'Completata'
    task.finishedAt = this.now()
    task.updatedAt = this.now()
    delete task.pendingApproval
    this.notify()
    this.schedule()
    return task
  }
  resume(id: string) {
    const task = this.require(id)
    if (task.status !== 'paused') throw Error('L’attività non è in pausa.')
    if (task.pendingApproval) throw Error('Questa attività attende un’autorizzazione: usa Autorizza o Annulla.')
    task.status = 'queued'
    task.progress = 'In coda'
    task.running = false
    task.updatedAt = this.now()
    delete task.error
    this.notify()
    this.schedule()
  }
  cancel(id: string) {
    const task = this.require(id)
    if (task.status === 'queued' || task.status === 'paused') {
      task.status = 'cancelled'
      task.running = false
      task.progress = 'Annullata'
      task.updatedAt = this.now()
      task.finishedAt = task.updatedAt
      delete task.pendingApproval
      this.notify()
      return
    }
    if (task.status !== 'running') throw Error('Attività già conclusa.')
    const entry = this.active.get(id)
    if (entry) {
      entry.mode = 'cancel'
      entry.ctrl.abort()
    }
    task.progress = 'Annullamento…'
    task.updatedAt = this.now()
    this.notify()
  }
  cancelAll() {
    let count = 0
    const now = this.now()
    for (const task of this.tasks) {
      if (task.status === 'queued' || task.status === 'paused') {
        task.status = 'cancelled'
        task.running = false
        task.progress = 'Annullata'
        task.updatedAt = now
        task.finishedAt = now
        delete task.pendingApproval
        count++
      } else if (task.status === 'running') {
        const entry = this.active.get(task.id)
        if (entry) {
          entry.mode = 'cancel'
          entry.ctrl.abort()
        }
        task.progress = 'Annullamento…'
        task.updatedAt = now
        count++
      }
    }
    this.notify()
    return count
  }
  retry(id: string) {
    const task = this.require(id)
    if (!FINISHED.has(task.status) && task.status !== 'paused')
      throw Error('L’attività è ancora in corso.')
    if (task.pendingApproval) throw Error('Questa attività attende un’autorizzazione: usa Autorizza o Annulla.')
    task.status = 'queued'
    task.running = false
    task.progress = 'In coda'
    task.updatedAt = this.now()
    delete task.result
    delete task.resultMeta
    delete task.output
    delete task.error
    delete task.startedAt
    delete task.finishedAt
    this.notify()
    this.schedule()
    return task
  }
  setPriority(id: string, value: TaskPriority) {
    const task = this.require(id)
    if (FINISHED.has(task.status)) throw Error('Attività già conclusa.')
    task.priority = priority(value)
    task.updatedAt = this.now()
    this.notify()
    this.schedule()
    return task
  }
  isActive() {
    return this.active.size
  }
  private require(id: string) {
    const task = this.get(id)
    if (!task) throw Error('Attività non trovata.')
    return task
  }
  abortAll() {
    for (const entry of this.active.values()) {
      entry.mode = 'cancel'
      entry.ctrl.abort()
    }
  }
}
