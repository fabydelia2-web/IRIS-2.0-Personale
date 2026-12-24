// Orchestrazione chat -> agenti in background: crea le attività nella TaskQueue
// condivisa e ne attende/monitora l'esito reale. Nessun import Electron.
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { assertRoleCapability, profileFor } from './cognitive'
import type { TaskQueue } from './task-queue'

export interface DelegateArgs {
  goal?: string
  role?: string
}

export interface DelegateStep {
  dependsOn?: number[]
  role: string
  kind?: string
  prompt: string
}

export interface DelegatedTask {
  id: string
  role: string
  kind: string
  prompt: string
  status: string
  result?: string
  error?: string
  output?: string
  pendingApproval?: string
}

export interface DelegateResult {
  goal: string
  orchestrationId: string
  verified?: boolean
  paused: boolean
  pendingApproval: string[]
  answer: string
  tasks: DelegatedTask[]
}

export interface DelegatorOptions {
  queue: TaskQueue
  plan?: (goal: string, signal: AbortSignal) => Promise<DelegateStep[]>
  fallbackRole?: string
  rejectApproval?: (id:string) => void
}

const FINISHED = new Set(['completed', 'error', 'cancelled', 'interrupted'])

function summarize(goal: string, orchestrationId: string, tasks: any[], paused: boolean): DelegateResult {
  const list: DelegatedTask[] = tasks.map((t) => ({
    id: t.id,
    role: t.role,
    kind: t.kind,
    prompt: String(t.prompt || '').slice(0, 260),
    status: t.status,
    ...(t.result ? { result: String(t.result).slice(0, 2500) } : {}),
    ...(t.error ? { error: String(t.error).slice(0, 600) } : {}),
    ...(t.output ? { output: t.output } : {}),
    ...(t.pendingApproval ? { pendingApproval: t.pendingApproval } : {})
  }))
  const completed = tasks.filter((t) => t.status === 'completed' && String(t.result ?? '').trim())
  const missing = tasks.filter((t) => t.status === 'completed' && !String(t.result ?? '').trim())
  const verify = completed.filter((t) => t.role === 'Verification Agent').sort((a,b) => (b.dependsOn?.length || 0) - (a.dependsOn?.length || 0))[0]
  let answer = ''
  if (verify?.result) answer = String(verify.result)
  else if (completed.length)
    answer = completed
      .map((t) => '[' + t.role + '] ' + String(t.result).slice(0, 3500))
      .join('\n\n')
  const failed = tasks.filter((t) => t.status === 'error' || t.status === 'cancelled' || t.status === 'interrupted')
  if (paused) {
    const waiting = tasks.filter((t) => t.status === 'paused')
    answer +=
      (answer ? '\n\n' : '') +
      'In attesa di autorizzazione esplicita per ' +
      waiting.map((t) => (t.kind === 'tool' ? t.tool : t.role || t.kind)).join(', ') +
      '.'
  }
  if (failed.length)
    answer += (answer ? '\n' : '') + 'Le attività non sono riuscite: ' + failed.map((t) => t.role + ': ' + (t.error || t.status)).join('; ')
  if (missing.length)
    answer = 'Risultato mancante per ' + missing.map(t => t.role).join(', ') + '.'
  if (!answer) answer = 'Nessun esito restituito dagli agenti.'
  return {
    goal,
    orchestrationId,
    paused,
    ...(failed.length || missing.length || !tasks.length ? {verified:false} : {}),
    pendingApproval: tasks.filter((t) => t.pendingApproval).map((t) => t.pendingApproval),
    answer: answer.slice(0, 9000),
    tasks: list
  }
}

export function createDelegator(options: DelegatorOptions) {
  const queue = options.queue
  const fallbackRole = options.fallbackRole || 'Research Agent'

  async function planSteps(goal: string, role: string | undefined, signal?: AbortSignal): Promise<DelegateStep[]> {
    if (role) {
      if (!profileFor(role)) throw Error('Agente non riconosciuto: ' + role)
      assertRoleCapability(role, 'write')
      return [{ role, kind: 'write', prompt: goal }]
    }
    if (options.plan) {
      try {
        const planned = await options.plan(goal, signal || new AbortController().signal)
        const steps = (Array.isArray(planned) ? planned : [])
          .filter((s) => s && typeof s.prompt === 'string' && s.prompt.trim())
          .slice(0, 5)
          .map((s) => {
            const r = profileFor(String(s.role || '')) ? String(s.role) : fallbackRole
            let safe = fallbackRole
            try {
              assertRoleCapability(r, 'write')
              safe = r
            } catch {}
            return { dependsOn: s.dependsOn, role: safe, kind: 'write', prompt: String(s.prompt).trim().slice(0, 1600) }
          })
        if (steps.length) return steps
      } catch {
        /* riplanifica con un singolo agente di ricerca */
      }
    }
    return [{ role: fallbackRole, kind: 'write', prompt: goal }]
  }

  async function delegate(args: DelegateArgs, ctx: { signal?: AbortSignal; onProgress?: (text: string) => void } = {}): Promise<DelegateResult> {
    const goal = String(args?.goal || '').trim().slice(0, 2000)
    if (goal.length < 2) throw Error('Indica un obiettivo da delegare agli agenti.')
    const role = args?.role ? String(args.role) : undefined
    const signal = ctx.signal
    signal?.throwIfAborted()
    ctx.onProgress?.('Pianificazione attività…')
    const steps = await planSteps(goal, role, signal)
    signal?.throwIfAborted()
    const ids:string[] = []
    const unique = new Map<string,string>()
    for (const [i,step] of steps.entries())
      if (step.dependsOn && (!Array.isArray(step.dependsOn) ||
        step.dependsOn.some(d => !Number.isInteger(d) || d < 0 || d >= i)))
        throw Error('Dipendenza non valida nel piano.')
    const orchestrationId = randomUUID()
    for (const [position,step] of steps.entries()) {
      const p = profileFor(step.role)
      if (!p) throw Error('Agente non riconosciuto: ' + step.role)
      assertRoleCapability(step.role, 'write')
      const dependencies = step.role === 'Verification Agent' && position > 0
        ? [...new Set(ids)] : (step.dependsOn || []).map(i => ids[i])
      const key = JSON.stringify([step.role,step.prompt,dependencies])
      const existing = unique.get(key)
      if (existing) { ids.push(existing); continue }
      const created = queue.add({
        dependsOn: dependencies,
        kind: 'write',
        role: step.role,
        prompt: step.prompt + (step.prompt.includes(goal) ? '' : '\n\nObiettivo generale: ' + goal),
        priority: 1,
        orchestrated: true,
        orchestrationId,
        fingerprint: 'delegate:' + orchestrationId + ':' + step.role
      })
      ids.push(created.id)
      unique.set(key,created.id)
    }
    if (unique.size > 1 && steps.at(-1)?.role !== 'Verification Agent') {
      queue.add({
        kind: 'write',
        role: 'Verification Agent',
        prompt:
          'Verifica se i risultati delle attività precedenti raggiungono l’obiettivo, segnala errori o informazioni mancanti e scrivi un breve esito finale in italiano.\nObiettivo: ' +
          goal,
        priority: 1,
        dependsOn: queue.list().filter((t) => t.orchestrationId === orchestrationId).map((t) => t.id),
        orchestrated: true,
        orchestrationId,
        fingerprint: 'delegate-verify:' + orchestrationId
      })
    }
    const mine = () => queue.list().filter((t) => t.orchestrationId === orchestrationId)
    try {
      for (;;) {
        signal?.throwIfAborted()
        const current = mine()
        const pending = current.filter((t) => !FINISHED.has(t.status))
        if (!pending.length) return summarize(goal, orchestrationId, current, false)
        const paused = current.filter((t) => t.status === 'paused')
        if (paused.length) {
          const running = current.some((t) => t.status === 'running')
          const runnable = current.some(
            (t) =>
              t.status === 'queued' &&
              (t.dependsOn || []).every((id) => {
                const d = queue.get(id)
                return !d || FINISHED.has(d.status)
              })
          )
          if (!running && !runnable) return summarize(goal, orchestrationId, current, true)
        }
        if (ctx.onProgress) {
          const activeTask = current.find((t) => t.status === 'running')
          if (activeTask) ctx.onProgress((activeTask.role || 'Agente') + ' al lavoro…')
        }
        await delay(50, undefined, signal ? { signal } : undefined)
      }
    } catch (e) {
      if (signal?.aborted) {
        for (const task of mine())
          if (!FINISHED.has(task.status)) {
            try {
              if (task.pendingApproval) options.rejectApproval?.(task.pendingApproval)
              queue.cancel(task.id)
            } catch {}
          }
      }
      throw e
    }
  }

  return { delegate }
}
