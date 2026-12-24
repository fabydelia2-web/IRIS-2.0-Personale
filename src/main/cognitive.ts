/** Pure policy and epistemic helpers for the cognitive/agent pipeline. */
export type EpistemicKind = 'known' | 'inferred' | 'verified'
export interface AgentProfile {
  id: string
  name: string
  objective: string
  context: string
  taskKinds: string[]
  tools: string[]
  maxInputChars: number
  maxOutputChars: number
  maxSteps: number
}

export const MAX_TOOL_STEPS = 18
const allRead = ['pc_list', 'pc_read', 'pc_search', 'pc_info', 'pc_processes']
const profiles: AgentProfile[] = [
  [
    'orchestrator',
    'Orchestrator Agent',
    'Coordina obiettivi e deleghe, evita duplicati e mantiene l’esito complessivo.',
    'Obiettivo, stato attività e soli risultati delle dipendenze.',
    ['write'],
    [],
    7000,
    9000,
    8
  ],
  [
    'planning',
    'Planning Agent',
    'Scompone un obiettivo in passi atomici, ordinati e verificabili.',
    'Obiettivo e vincoli espliciti, senza accesso ai dati personali.',
    ['write'],
    [],
    4000,
    5000,
    3
  ],
  [
    'desktop',
    'Desktop Agent',
    'Spiega o propone interazioni desktop; non compie azioni UI senza approvazione.',
    'Richiesta, stato esplicito della finestra/visione.',
    ['write', 'tool'],
    ['ui_click', 'ui_type', 'pc_open_path', 'pc_open_app'],
    5000,
    6000,
    3
  ],
  [
    'vision',
    'Vision Agent',
    'Descrive evidenze OCR ricevute e separa osservazione da interpretazione.',
    'Solo testo OCR e metadati forniti dall’utente/backend.',
    ['write'],
    ['ocr_screen', 'ocr_image'],
    6000,
    6000,
    2
  ],
  [
    'file',
    'File Agent',
    'Trova, legge o prepara contenuti di file entro gli strumenti autorizzati.',
    'Richiesta e risultati file esplicitamente forniti.',
    ['write', 'scan', 'review', 'tool'],
    ['pc_list', 'pc_read', 'pc_search', 'pc_write', 'pc_open_path'],
    9000,
    10000,
    4
  ],
  [
    'terminal',
    'Terminal Agent',
    'Analizza comandi e output PowerShell; ogni esecuzione passa dal gateway permessi.',
    'Richiesta e output del gateway, nessuna autorizzazione implicita.',
    ['write', 'tool'],
    ['pc_terminal'],
    6000,
    6000,
    2
  ],
  [
    'coding',
    'Coding Agent',
    'Analizza codice e propone modifiche motivate; non installa né applica patch.',
    'Codice/estratti forniti e vincoli del progetto.',
    ['write', 'review'],
    ['pc_read', 'pc_search'],
    10000,
    10000,
    3
  ],
  [
    'research',
    'Research Agent',
    'Organizza evidenze locali e segnala limiti; non dichiara ricerche web non eseguite.',
    'Risultati locali e fonti consegnate come dati.',
    ['write', 'scan', 'review', 'tool'],
    [...allRead, 'weather', 'web_search', 'web_lookup', 'bg_browse', 'bg_web_task'],
    9000,
    9000,
    4
  ],
  [
    'memory',
    'Memory Agent',
    'Riepiloga memoria consegnata e propone aggiornamenti solo su richiesta.',
    'Solo record di memoria selezionati; niente accesso autonomo.',
    ['write'],
    [],
    5000,
    5000,
    2
  ],
  [
    'voice',
    'Voice Agent',
    'Prepara risposte adatte alla lettura vocale e sintetizza richieste vocali.',
    'Testo conversazione consegnato.',
    ['write'],
    [],
    3000,
    3000,
    1
  ],
  [
    'browser',
    'Browser Agent',
    'Prepara ricerche o analizza contenuti browser forniti; nessuna navigazione autonoma.',
    'URL/testo browser forniti dall’utente.',
    ['write'],
    [],
    5000,
    5000,
    2
  ],
  [
    'diagnostic',
    'Diagnostic Agent',
    'Diagnostica problemi da log e dati forniti, indicando verifiche mancanti.',
    'Log e risultati tecnici consegnati.',
    ['write', 'review'],
    ['pc_info', 'pc_processes', 'pc_read'],
    8000,
    8000,
    3
  ],
  [
    'security',
    'Security Agent',
    'Valuta minacce e permessi; non concede autorizzazioni.',
    'Richiesta, assessment e metadati tool, mai segreti.',
    ['write', 'review'],
    ['pc_read'],
    6000,
    6000,
    2
  ],
  [
    'verification',
    'Verification Agent',
    'Confronta l’obiettivo con risultati dipendenti e distingue controlli svolti da supposizioni.',
    'Obiettivo e risultati strutturati delle dipendenze.',
    ['write', 'review'],
    [],
    8000,
    8000,
    2
  ],
  [
    'update',
    'Update Agent',
    'Pianifica aggiornamenti su copia isolata e riepiloga verifiche riportate.',
    'Stato build/test fornito; nessuna installazione.',
    ['write', 'review'],
    [],
    6000,
    6000,
    2
  ],
  [
    'resource',
    'Resource Agent',
    'Interpreta misure hardware reali e suggerisce limiti prudenti.',
    'Solo misure raccolte dagli strumenti.',
    ['write', 'tool'],
    ['pc_info', 'pc_processes'],
    4000,
    4000,
    2
  ],
  [
    'task',
    'Task Manager Agent',
    'Organizza priorità e dipendenze senza creare cicli o deleghe ricorsive.',
    'Stato della coda e obiettivo.',
    ['write'],
    [],
    4000,
    4000,
    2
  ]
].map(([id, name, objective, context, taskKinds, tools, maxInputChars, maxOutputChars, maxSteps]: any) => ({
  id,
  name,
  objective,
  context,
  taskKinds,
  tools,
  maxInputChars,
  maxOutputChars,
  maxSteps: tools.length ? MAX_TOOL_STEPS : maxSteps
}))

export const AGENT_PROFILES = profiles
export const profileFor = (name: string) => profiles.find((p) => p.name === name)
export function assertRoleCapability(role: string, kind: string, tool?: string) {
  const p = profileFor(role)
  if (!p) throw Error('Agente non riconosciuto.')
  if (!p.taskKinds.includes(kind)) throw Error(role + ' non è autorizzato per attività di tipo ' + kind + '.')
  if (kind === 'tool' && (!tool || !p.tools.includes(tool)))
    throw Error(role + ' non è autorizzato a usare questo strumento.')
  return p
}

export interface Evidence {
  kind: EpistemicKind
  statement: string
  source: string
}
export function evidence(kind: EpistemicKind, statement: string, source: string): Evidence {
  return { kind, statement: String(statement).slice(0, 1200), source: String(source).slice(0, 240) }
}
export function cognitiveContext(
  goal: string,
  deps: Array<{ id: string; role: string; result?: string; resultMeta?: any }>
) {
  return {
    goal: String(goal).slice(0, 3000),
    dependencies: deps
      .slice(0, 8)
      .map((d) => ({
        id: d.id,
        role: d.role,
        result: String(d.result || '').slice(0, 2200),
        evidence: d.resultMeta?.evidence || []
      }))
  }
}

import { rankModels, type AIModel, type ModelTask } from './ai-engine'
export function routeModel(
  role: string,
  inventory: AIModel[],
  configured: Record<string, string> = {},
  preferred?: AIModel
) {
  const profile = profileFor(role)
  if (!profile) throw Error('Ruolo non riconosciuto.')
  const tasks: Record<string, ModelTask> = {
    vision: 'vision',
    coding: 'coding',
    planning: 'planning',
    reasoning: 'reasoning',
    voice: 'voice'
  }
  const task = tasks[profile.id] || 'chat'
  const lean = ['research', 'memory', 'task', 'resource', 'browser', 'file'].includes(profile.id)
  return rankModels(inventory, task, {
    fixed: configured[profile.id],
    pressure: lean
  })[0]?.model
}

export function sideEffect(tool?: {name:string; risk?:string}) {
  return !!tool && (tool.risk === 'write' || tool.risk === 'sensitive' ||
    ['agent_orchestrate','pc_open_path','pc_open_app','telegram_send','bg_web_task'].includes(tool.name))
}

export function repeatedCall() {
  const history: string[] = []
  return (name: string, args: unknown, once = false) => {
    const signature = JSON.stringify([name, args], (_, value) =>
      value && typeof value === 'object' && !Array.isArray(value)
        ? Object.fromEntries(Object.entries(value).sort(([a],[b]) => a.localeCompare(b)))
        : value)
    if (once && history.includes(signature)) return true
    history.push(signature)
    if (history.length > MAX_TOOL_STEPS) history.shift()
    // Stop before starting a third identical cycle, including A-B-A-B-A.
    for (let period = 1; period * 2 < history.length; period++) {
      if (history.slice(-period - 1).every((item,i) => item === history.at(i - 2 * period - 1))) return true
    }
    return false
  }
}

export function requestPlan(text: string) {
  const simple = /^(?:iris[, ]+)?(?:ciao|buon(?:giorno|asera)|grazie|come stai|ok|a presto)[\s!?.]*$/i.test(text.trim())
  const delegate = /\b(?:delega|agenti|background|in secondo piano|report|ricerca approfondita)\b/i.test(text)
  const complex = delegate || /\b(?:poi|infine|successivamente|passaggi|progetto|e (?:crea|scrivi|correggi|verifica|salva))\b/i.test(text) || text.length > 450
  const sensitive = /\b(?:elimina|cancella|installa|disinstalla|acquista|spegni|invia)\b/i.test(text)
  const question = /^(?:chi|cosa|come|quando|quale|quanto|dove|perché|spiega)\b/i.test(text)
  return { simple, complex, delegate, sensitive, question, limit: complex ? MAX_TOOL_STEPS : question ? 12 : 16 }
}

export const finalSummary = 'Concludi senza altre azioni. Spiega in poche parole cosa hai completato, cosa resta da fare e perché, basandoti solo sugli esiti verificati. Non ripetere chiamate o dati tecnici.'
