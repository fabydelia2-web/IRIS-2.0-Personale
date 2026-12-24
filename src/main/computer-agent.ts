// Agente di controllo del computer: ciclo Osserva → Decide → Agisci → Verifica.
// Modulo puro con dipendenze iniettabili (cattura schermo, modello visivo, esecutore).
// Si arresta subito con AbortSignal (pulsante Stop o tasto Esc) e non supera 12 passi.

export const COMPUTER_AGENT_TOOLS = [
  'pc_open_app',
  'pc_move_mouse',
  'pc_click',
  'pc_double_click',
  'pc_type',
  'pc_hotkey',
  'pc_scroll',
  'pc_wait'
] as const

export type ComputerActionTool = (typeof COMPUTER_AGENT_TOOLS)[number]

export interface AgentAction {
  tool: string // Il modello propone un nome, il ciclo lo valida prima di execute.
  args: Record<string, any>
}

export interface AgentDecision {
  done: boolean
  action?: AgentAction
  summary?: string
}

export interface AgentStepRecord {
  step: number
  tool: string
  args: Record<string, any>
  ok: boolean
  result: string
}

export interface ComputerProgressEvent {
  type: 'computer-step'
  active: boolean
  step: number
  maxSteps: number
  phase: 'observe' | 'decide' | 'act' | 'verify' | 'done' | 'stopped' | 'error'
  action?: string
  detail?: string
  ok?: boolean
}

type Focus = {handle:string; pid:number; title:string; modal:boolean; error:boolean; displayId:string}
export interface ComputerAgentOptions {
  focus?: () => Focus
  ocr?: (image:string,signal:AbortSignal) => Promise<string>
  goal: string
  maxSteps?: number
  capture: (displayId?:string) => Promise<string>
  decide: (input: {
    goal: string
    step: number
    maxSteps: number
    screenshot: string
    history: AgentStepRecord[]
    signal: AbortSignal
  }) => Promise<unknown>
  execute: (
    tool: string,
    args: Record<string, any>,
    signal: AbortSignal
  ) => Promise<{ status: string; result?: any; error?: string; approvalId?: string; preview?: unknown; assessment?: { why?: string } }>
  signal?: AbortSignal
  onStep?: (event: ComputerProgressEvent) => void
  wait?: (ms: number, signal: AbortSignal) => Promise<void>
  stepDelayMs?: number
}

export interface ComputerAgentResult {
  ok: boolean
  done: boolean
  action?: {name:string; args:Record<string,any>; approvalId:string; preview?:unknown; assessment?:{why?:string}}
  cancelled?: boolean
  steps: number
  maxSteps: number
  summary: string
  history: AgentStepRecord[]
  limitReached?: boolean
  error?: string
}

/** Estrae in modo tollerante la decisione JSON (o tool call nativa) dal modello visivo. */
export function parseAgentDecision(raw: any): AgentDecision {
  let value = raw
  if (value && typeof value === 'object' && Array.isArray(value.toolCalls) && value.toolCalls.length) {
    const fn = value.toolCalls[0]?.function || value.toolCalls[0]
    let args = fn?.arguments ?? fn?.args ?? {}
    if (typeof args === 'string') {
      try {
        args = JSON.parse(args)
      } catch {
        args = {}
      }
    }
    value = { done: false, action: { tool: fn?.name, args: args && typeof args === 'object' ? args : {} } }
  } else if (value && typeof value === 'object' && typeof value.text === 'string') {
    value = value.text
  }
  if (typeof value === 'string') {
    let text = value.trim()
    // Rimuove eventuali blocchi di codice o testo attorno al primo oggetto JSON.
    const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i)
    if (fenced) text = fenced[1].trim()
    if (!text.startsWith('{')) {
      const start = text.indexOf('{')
      const end = text.lastIndexOf('}')
      if (start < 0 || end <= start) throw Error('Decisione dell’agente non leggibile.')
      text = text.slice(start, end + 1)
    }
    try {
      value = JSON.parse(text)
    } catch {
      throw Error('Decisione dell’agente non valida.')
    }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw Error('Decisione dell’agente non valida.')
  // Formato compatto iris_tool_call / action diretto.
  if (value.iris_tool_call && typeof value.iris_tool_call === 'object') {
    return {
      done: false,
      action: {
        tool: String(value.iris_tool_call.name || ''),
        args: value.iris_tool_call.arguments || value.iris_tool_call.args || {}
      }
    }
  }
  const done = value.done === true || value.completato === true
  if (done)
    return {
      done: true,
      summary: String(value.summary || value.riepilogo || 'Obiettivo completato.').slice(0, 600)
    }
  const candidate = value.action || value.azione || value
  const tool = String(candidate?.tool || candidate?.name || '')
  let args = candidate?.args ?? candidate?.arguments ?? {}
  if (typeof args === 'string') {
    try {
      args = JSON.parse(args)
    } catch {
      throw Error('Parametri azione non validi.')
    }
  }
  if (!tool) throw Error('Azione mancante nella decisione dell’agente.')
  if (!args || typeof args !== 'object' || Array.isArray(args))
    throw Error('Parametri azione non validi.')
  return { done: false, action: { tool: tool, args } }
}

/** Riconosce richieste multi-passo di controllo del computer (da chat o voce). */
export function isComputerUseGoal(text: string): boolean {
  const t = String(text ?? '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
  if (!t || t.length > 1200) return false
  // Esclude richieste di codice, file o comandi shell espliciti.
  if (/\b(?:powershell|terminale|cmd|script|python|javascript|node|file|cartella|documento|\.exe|\.txt)\b/.test(t))
    return false
  const target =
    /\b(?:opera|opera gx|brave|chrome|firefox|edge|spotify|youtube|steam|discord|bambu(?: studio)?|blocco note|paint|calcolatrice|esplora file|impostazioni|browser|sito|pagina web|app|applicazione|programma|finestra|desktop|schermo|playlist|video|canzone|brano|ricerca)\b/.test(
      t
    )
  const open = /\b(?:apri|avvia|lancia|entra|accedi|vai su|naviga)\b/.test(t)
  const uiVerb =
    /(?:,|\be poi\b|\bpoi\b|\be\b)\s*(?:cerca|digita|scrivi|clicca|seleziona|riproduci|avvia|fai partire|falla partire|metti|scorri|premi|compila|scegli|guarda|ascolta|vai su|naviga|apri|accetta|cookie|login)\b/.test(
      t
    )
  const multiClause = /\b(?:apri|avvia|lancia)\b.*(?:,|\be poi\b|\bpoi\b).+\b(?:cerca|clicca|digita|scrivi|seleziona|riproduci|falla partire|fai partire|metti|vai su|naviga|premi|scorri|scegli|compila)\b/.test(
    t
  )
  const directPc =
    /\bclicca\b/.test(t) &&
    /\b(?:scrivi|digita|pulsante|menu|casella|finestra|schermo|coordinate|icona)\b/.test(t)
  const playMedia =
    /\b(?:cerca|scegli|seleziona)\b.*\b(?:playlist|canzone|brano|video)\b/.test(t) &&
    /\b(?:riproduci|falla partire|fai partire|avvia la riproduzione|metti)\b/.test(t)
  if (directPc) return true
  if (!target) return false
  return (open && (uiVerb || multiClause)) || playMedia
}

const ACTION_LABEL: Record<string, string> = {
  pc_open_app: 'Apro l’applicazione',
  pc_move_mouse: 'Sposto il mouse',
  pc_click: 'Clicco',
  pc_double_click: 'Doppio clic',
  pc_type: 'Scrivo il testo',
  pc_hotkey: 'Premo la scorciatoia',
  pc_scroll: 'Scorro',
  pc_wait: 'Attendo'
}

export function describeAgentAction(tool: string, args: Record<string, any> = {}): string {
  const base = ACTION_LABEL[tool] || tool
  if (tool === 'pc_open_app' && args.id) return `${base} ${String(args.id).slice(0, 40)}`
  if ((tool === 'pc_click' || tool === 'pc_double_click' || tool === 'pc_move_mouse') && args.x !== undefined && args.y !== undefined)
    return `${base} (${Math.round(Number(args.x))}, ${Math.round(Number(args.y))})`
  if (tool === 'pc_type' && args.text) return `${base} «${String(args.text).replace(/\s+/g, ' ').slice(0, 32)}»`
  if (tool === 'pc_hotkey' && args.keys) return `${base} ${String(args.keys).slice(0, 30)}`
  if (tool === 'pc_scroll' && args.notches !== undefined) return `${base} ${args.notches}`
  return base
}

function abortableWait(ms: number, signal: AbortSignal) {
  if (signal.aborted) return Promise.reject(Error('Operazione annullata.'))
  return new Promise<void>((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer)
      reject(Error('Operazione annullata.'))
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort)
      resolve()
    }, ms)
    signal.addEventListener('abort', abort, { once: true })
  })
}

function compactResult(value: any, error?: string): string {
  if (error) return String(error).slice(0, 400)
  try {
    const s = JSON.stringify(value ?? {})
    return (s || '{}').slice(0, 600)
  } catch {
    return 'Risultato non serializzabile.'
  }
}

/** Esegue il ciclo autonomo fino a completamento visibile o arresto. */
export async function runComputerAgent(options: ComputerAgentOptions): Promise<ComputerAgentResult> {
  const maxSteps = Math.max(1, Math.min(12, Math.floor(Number(options.maxSteps) || 12)))
  const stepDelay = Math.max(80, Math.min(300, Math.floor(Number(options.stepDelayMs) || 150)))
  const controller = new AbortController()
  const onAbort = () => controller.abort()
  if (options.signal?.aborted) controller.abort()
  else options.signal?.addEventListener('abort', onAbort, { once: true })
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(360000)])
  let clickScreen = ''
  let pending: {before:Focus; screen:string; expected:string; pid?:number; tool:string} | undefined
  function observe() {
    const focus = options.focus?.()
    if (focus?.modal || focus?.error) throw Error('Finestra modale o errore rilevato. Intervento manuale necessario.')
    return focus
  }
  const normalized = (s:string) => s.normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim()
  let failedAction = ''
  let confirmed = false
  const wait = options.wait || abortableWait
  const history: AgentStepRecord[] = []
  let step = 0
  const emit = (event: Omit<ComputerProgressEvent, 'type' | 'maxSteps'>) => {
    try {
      options.onStep?.({ type: 'computer-step', maxSteps, ...event })
    } catch {
      /* il progresso UI non deve interrompere l’agente */
    }
  }
  const cancelled = (): ComputerAgentResult => {
    emit({ active: false, step, phase: 'stopped', detail: 'Operazione annullata.', ok: false })
    return {
      ok: false,
      done: false,
      cancelled: true,
      steps: history.length,
      maxSteps,
      summary: 'Operazione annullata.',
      history
    }
  }

  try {
    for (step = 1; step <= maxSteps; step++) {
      signal.throwIfAborted()
      emit({ active: true, step, phase: 'observe', detail: 'Osservo lo schermo…' })
      let before = observe()
      let screenshot = await options.capture(before?.displayId)
      if (!screenshot) throw Error('Schermata non disponibile.')
      if (before && pending) {
        const previous = pending
        pending = undefined
        if (previous.tool === 'pc_open_app') {
          if (!previous.pid || previous.pid !== before.pid)
            throw Error('L’applicazione richiesta non è in primo piano.')
        } else {
          if (before.displayId !== previous.before.displayId)
            throw Error('Monitor cambiato dopo l’azione. Esito non verificabile.')
          const expected = normalized(previous.expected)
          const titleMatch = normalized(before.title).includes(expected) &&
            !normalized(previous.before.title).includes(expected)
          let found = expected.length >= 3 && titleMatch
          if (!found && options.ocr && expected.length >= 3 && screenshot !== previous.screen) {
            const after = normalized(await options.ocr(screenshot,signal))
            if (/\b(?:accesso negato|errore inatteso|access denied|operazione non riuscita)\b/i.test(after))
              throw Error('Errore visibile dopo l’azione. Nessuna ripetizione automatica.')
            if (after.includes(expected)) found = !normalized(await options.ocr(previous.screen,signal)).includes(expected)
          }
          if (!found) {
            await wait(Math.max(stepDelay,350),signal)
            const refreshed = observe()
            if (!refreshed || refreshed.displayId !== before.displayId || expected.length < 3 || !normalized(refreshed.title).includes(expected) ||
                normalized(previous.before.title).includes(expected))
              throw Error('Effetto atteso non confermato da finestra o OCR. Nessun altro input inviato.')
            before = refreshed
            screenshot = await options.capture(before.displayId)
            if (!screenshot) throw Error('Schermata aggiornata non disponibile.')
          }
        }
        const current = observe()
        if (!current || current.handle !== before.handle || current.pid !== before.pid ||
            current.title !== before.title || current.displayId !== before.displayId)
          throw Error('Focus cambiato durante la verifica. Esito non confermato.')
        confirmed = true
        history[history.length - 1].ok = true
        clickScreen = ''
      }
      signal.throwIfAborted()
      emit({ active: true, step, phase: 'decide', detail: 'Analizzo la schermata…' })
      const raw = await options.decide({
        goal: String(options.goal || '').slice(0, 2000),
        step,
        maxSteps,
        screenshot,
        history: history.map((h) => ({ ...h })),
        signal
      })
      signal.throwIfAborted()
      let decision: AgentDecision
      try {
        decision = parseAgentDecision(raw)
      } catch (e: any) {
        const error = String(e?.message || e).slice(0, 300)
        history.push({ step, tool: 'decisione', args: {}, ok: false, result: error })
        emit({ active: true, step, phase: 'error', detail: error, ok: false })
        await wait(stepDelay, signal)
        continue
      }
      if (decision.done) {
        if (!confirmed || failedAction || (clickScreen && screenshot === clickScreen)) {
          const summary = 'Obiettivo non confermato dalla verifica sul desktop.'
          emit({ active:false, step, phase:'stopped', detail:summary, ok:false })
          return { ok:false, done:true, steps:step, maxSteps, summary, history, error:summary }
        }
        const summary = (decision.summary || 'Obiettivo completato.').slice(0, 600)
        emit({ active: false, step, phase: 'done', detail: summary, ok: true })
        return { ok: true, done: true, steps: step, maxSteps, summary, history }
      }
      const action = decision.action!
      const allowed = (COMPUTER_AGENT_TOOLS as readonly string[]).includes(action.tool)
      if (!allowed || JSON.stringify(action.args).length > 6000) {
        const error = !allowed
          ? 'Azione non consentita all’agente: ' + String(action.tool).slice(0, 60)
          : 'Parametri azione troppo grandi.'
        history.push({ step, tool: String(action.tool || 'azione'), args: {}, ok: false, result: error })
        emit({ active: true, step, phase: 'error', action: action.tool, detail: error, ok: false })
        await wait(stepDelay, signal)
        continue
      }
      const click = action.tool === 'pc_click' || action.tool === 'pc_double_click'
      const signature = JSON.stringify([action.tool,Object.entries(action.args).filter(([key]) => key !== 'expectedText').sort()])
      if (signature === failedAction || (click && screenshot === clickScreen))
        throw Error('Nessun cambiamento verificabile. Azione ripetuta interrotta.')
      if (click) clickScreen = screenshot
      const needsEvidence = click || action.tool === 'pc_hotkey' || action.tool === 'pc_scroll'
      const expected = String(action.args.expectedText || '').trim().slice(0,120)
      delete action.args.expectedText
      if (before && needsEvidence && expected.length < 3)
        throw Error('Manca un risultato visibile da verificare. Azione sospesa.')
      if (before && (click || action.tool === 'pc_move_mouse')) {
        if (action.args.displayId && String(action.args.displayId) !== before.displayId)
          throw Error('Monitor diverso da quello osservato.')
        if ((action.args.space && action.args.space !== 'normalized') ||
            ![action.args.x,action.args.y].every(n=>Number.isFinite(n) && n>=0 && n<=1000))
          throw Error('Coordinate non valide per la schermata osservata.')
        action.args.displayId = before.displayId
      }
      if (before && action.tool !== 'pc_wait') {
        const now = observe()
        if (!now || before.handle !== now.handle || now.pid !== before.pid || before.displayId !== now.displayId ||
            before.title !== now.title) throw Error('Focus cambiato durante la decisione. Input annullato.')
      }
      const label = describeAgentAction(action.tool, action.args)
      emit({ active: true, step, phase: 'act', action: action.tool, detail: label })
      const outcome = await options.execute(action.tool, action.args, signal)
      if (signal.aborted || outcome.status === 'cancelled') return cancelled()
      if (outcome.status === 'approval_required' && outcome.approvalId) {
        const summary = 'Azione in attesa di autorizzazione.'
        emit({active:false,step,phase:'stopped',detail:summary,ok:false})
        return {ok:false,done:false,steps:step,maxSteps,summary,history,
          action:{name:action.tool,args:action.args,approvalId:outcome.approvalId,preview:outcome.preview,assessment:outcome.assessment}}
      }
      const ok = outcome.status === 'ok' && outcome.result?.verified !== false
      if (action.tool !== 'pc_wait') {
        confirmed = ok && (outcome.result?.verified === true || (action.tool === 'pc_open_app' && outcome.result?.windowVerified === true && !!outcome.result.pid))
        failedAction = ok ? '' : signature
      }
      if (ok && before && (needsEvidence || action.tool === 'pc_open_app')) {
        pending = {before,screen:screenshot,expected,pid:outcome.result?.pid,tool:action.tool}
        confirmed = false
      }
      const result = ok
        ? compactResult(outcome.result)
        : compactResult(undefined, outcome.error || outcome.assessment?.why || 'Azione non completata.')
      history.push({ step, tool: action.tool, args: action.args, ok: ok && !pending, result })
      emit({
        active: true,
        step,
        phase: 'verify',
        action: action.tool,
        detail: ok ? 'Azione eseguita, verifico il risultato…' : 'Azione non riuscita: ' + result.slice(0, 120),
        ok: pending ? undefined : ok
      })
      if (!ok && ['timeout','blocked'].includes(outcome.status)) throw Error('Azione interrotta. ' + result)
      await wait(stepDelay, signal)
    }
    const summary = `Limite di ${maxSteps} passi raggiunto senza completare l’obiettivo.`
    emit({ active: false, step: maxSteps, phase: 'stopped', detail: summary, ok: false })
    return { ok: false, done: false, steps: history.length, maxSteps, summary, history, limitReached: true }
  } catch (e: any) {
    if (controller.signal.aborted) return cancelled()
    const error = String(e?.message || e).slice(0, 400)
    emit({ active: false, step: Math.max(1, step), phase: 'error', detail: error, ok: false })
    return {
      ok: false,
      done: false,
      steps: history.length,
      maxSteps,
      summary: 'Errore dell’agente computer: ' + error,
      history,
      error
    }
  } finally {
    options.signal?.removeEventListener('abort', onAbort)
  }
}
