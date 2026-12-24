import { spawn } from 'node:child_process'
import { runtimeAsset } from './runtime-assets'
import type { ToolRegistry, ToolParam } from './tools'
import { registerBrowser } from './headless-browser'
import { pythonExecutable } from './python-runtime'

export const BRIDGE_IDLE_MS = 60_000
const workers = new Set<BridgeWorker>()
let closing = false

// Una sola richiesta in corso per processo. L'annullamento non tocca altri turni.
class BridgeWorker {
  private child
  private idle?: NodeJS.Timeout
  private pending?: { finish: (error?: Error, value?: any) => void }
  private output = ''
  private error = ''
  constructor(readonly kind: string) {
    const script = runtimeAsset(kind === 'cad' ? 'cad_bridge.py' : 'os_bridge.py')
    const p = this.child = spawn(pythonExecutable(), ['-B', script, '--worker', kind], { windowsHide: true, stdio: 'pipe' })
    workers.add(this)
    p.on('error', e => this.stop(e))
    p.stdin.on('error', e => this.stop(e))
    p.stderr.setEncoding('utf8').on('data', chunk => { this.error = (this.error + chunk).slice(-600) })
    p.stdout.setEncoding('utf8').on('data', chunk => {
      this.output += chunk
      if (this.output.length > 16000000) return this.stop(Error('Risposta Python troppo grande'))
      if (!this.output.endsWith('\n')) return
      try {
        const data = JSON.parse(this.output)
        this.pending?.finish(data.error ? Error(data.error) : undefined, data.result)
      } catch {
        this.stop(Error('Risposta Python non valida'))
      }
    })
    p.once('close', () => this.stop(Error(this.error || 'Bridge Python terminato')))
  }
  get available() { return !this.pending }
  private reference(active: boolean) {
    for (const handle of [this.child, this.child.stdin, this.child.stdout, this.child.stderr])
      if (active) handle.ref?.()
      else handle.unref?.()
  }
  stop(error?: Error) {
    if (!workers.delete(this)) return
    clearTimeout(this.idle)
    const p = this.child
    if (this.pending || error) {
      this.pending?.finish(error || Error('Bridge interrotto'))
      if (p.pid && p.exitCode === null && p.signalCode === null) p.kill()
    } else {
      p.stdin.end()
      const guard = setTimeout(() => { if (p.exitCode === null) p.kill() }, 5000)
      guard.unref()
      p.once('close', () => clearTimeout(guard))
    }
  }
  request(payload: string, signal: AbortSignal | undefined, timeout: number) {
    clearTimeout(this.idle)
    this.reference(true)
    this.output = this.error = ''
    return new Promise<any>((resolve, reject) => {
      const cancel = () => this.stop(Error('Bridge interrotto o timeout'))
      const deadline = setTimeout(cancel, timeout)
      deadline.unref()
      signal?.addEventListener('abort', cancel, { once: true })
      this.pending = { finish: (error, value) => {
        this.pending = undefined
        clearTimeout(deadline)
        signal?.removeEventListener('abort', cancel)
        this.output = this.error = ''
        if (workers.has(this)) {
          this.idle = setTimeout(() => this.stop(), BRIDGE_IDLE_MS)
          this.idle.unref()
          this.reference(false)
        }
        if (error) reject(error)
        else resolve(value)
      } }
      this.child.stdin.write(payload + '\n')
    })
  }
}
export function closeBridges() {
  closing = true
  for (const worker of workers) worker.stop()
}
export async function bridge(tool: string, args: any, signal?: AbortSignal, timeout = 14000) {
  signal?.throwIfAborted()
  if (closing) throw Error('IRIS in chiusura.')
  const payload = JSON.stringify({ tool, args })
  const kind = tool.startsWith('cad_') ? 'cad'
    : ['bg_browse', 'bg_web_task'].includes(tool) ? 'web'
    : ['os_power','os_gpu_stats','stats','os_recycle_bin','os_screen_ocr_fast'].includes(tool) ? 'contained' : 'os'
  const worker = [...workers].find(w => w.kind === kind && w.available) ?? new BridgeWorker(kind)
  return worker.request(payload, signal, timeout)
}
const str = (description: string, required = false): ToolParam => ({
  type: 'string',
  description,
  required,
  maxLength: 16000
})
const num = (description: string, min = 0, max = 4294967295): ToolParam => ({
  type: 'number',
  description,
  min,
  max
})
const choice = (values: string, required = true): ToolParam => ({
  ...str(values, required),
  enum: values.split(' ')
})
export function recycleAction(action: unknown, text = '') {
  const request = text.trim()
  // Require a direct order. Quoted examples, reminders and questions about the operation stay read-only.
  const order = request.replace(/^(?:(?:ehi |ciao )?iris\b[,\s]*|per (?:favore|cortesia)[,\s]+|(?:puoi|potresti|devi|voglio|vorrei|ti chiedo di)\s+)+/i, '')
  const explicit = /^(?:(?:svuota|svuotare|pulisci)\s+(?:tutto\s+)?(?:(?:il|questo|il mio)\s+)?cestino|elimina tutto dal cestino)(?: di (?:windows|sistema))?(?:,? (?:ora|adesso|subito|per favore|grazie))?[.!?]*$/i
  return action === 'empty' && explicit.test(order) ? 'empty' : 'count'
}

export function watchRuleRequested(text: string) {
  return /\b(?:regol[ae]|resident[ei]|watch(?:er)?|monitor\w*|sorvegli\w*|avvis\w*|notific\w*|pianific\w*|programm\w*|quando\s+(?:finisce|si\s+chiude|esce|diventa|scende|supera|arriva|ricomincia|compare)|ogni\s+(?:giorno|volta|ora|tot|minut[oi]|second[oi])|intervall[oi]|in\s+background|background|al\s+termine|all['’]?uscit[ae]|aspetta\s+che|attendi\s+che|sposta(?:re|lo|li|la|le)?\s+(?:i\s+|il\s+|i\s+miei\s+)?file|estension[ei]|soglia)\b/i.test(
    String(text || '')
  )
}

export function desktopToolsFor<T extends { name: string }>(tools: T[], text: string) {
  const typing = /\b(?:scrivi|scrivere|digita|inserisci|incolla|trascrivi)\b/i.test(text) &&
    /\b(?:blocco\s*note|notepad|finestra|editor|documento|campo)\b/i.test(text)
  const stats = /\b(?:gpu|vram|rtx\s*5070|scheda video|cpu|ram|temperatura)\b/i.test(text)
  const audio = /\b(?:volume|audio|muto|mute|silenzia|riattiva l.audio)\b/i.test(text)
  return tools.filter(({ name }) => {
    if (name === 'os_audio_mixer') return !typing && (!stats || audio)
    if (name === 'os_ui_type') return typing || (!stats && !audio)
    if (name === 'os_gpu_stats') return stats || (!typing && !audio)
    if (name === 'os_watch_rule') return watchRuleRequested(text)
    return true
  })
}

export function registerNerves(registry: ToolRegistry, watch: any, invoke = bridge) {
  const add = (
    name: string,
    description: string,
    params: Record<string, ToolParam>,
    run?: (a: any, s: AbortSignal, userText?: string) => Promise<any>
  ) =>
    registry.register({
      name,
      description,
      params,
      category: 'system',
      agent: 'PC Agent',
      timeoutMs: 60000,
      async run(a, { signal, userText }) {
        return run ? run(a, signal, userText) : invoke(name, a, signal, 58000)
      }
    })
  const process = str('Processo .exe'),
    monitor = num('Monitor da 1', 1, 32),
    level = num('Percentuale', 0, 100)
  const target = {
    hwnd: num('Handle finestra', 1),
    pid: num('PID', 1),
    process,
    title: str('Parte del titolo')
  }
  const control = {
    ...target,
    name: str('Nome esatto'),
    automationId: str('ID UIA')
  }
  add('os_recycle_bin', 'Cestino: count per qualsiasi domanda. empty solo su ordine esplicito di svuotamento definitivo.',
    { action: choice('count empty', false) },
    async (a, s, text) => {
      const action = recycleAction(a.action, text)
      const result = await invoke('os_recycle_bin', { action }, s)
      return { ...result, action, ...(action !== a.action && a.action === 'empty'
        ? { message: 'Solo conteggio eseguito. Nessuno svuotamento richiesto.' } : {}) }
    }
  )
  add(
    'os_window_control',
    'Finestre Windows e UWP. Usa hwnd univoco. activate solo su richiesta esplicita.',
    {
      ...target,
      monitor: str("primary, secondary o numero restituito da list"),
      action: choice('list activate minimize maximize left right move close', false)
    }
  )
  add('os_ui_inspect', 'Albero controlli UIA della finestra', target)
  add('os_ui_click', 'Invoca per name o automationId senza mouse', control)
  add('os_ui_type', 'Solo inserimento testo in una finestra (es. scrivi in Blocco Note: process notepad.exe, text). Controlli Edit o Document, name e automationId facoltativi.', {
    ...control,
    text: str('Testo', true)
  })
  add('os_screen_ocr_fast', 'OCR locale di file immagine, finestra o desktop', {
    ...target,
    path: str('Immagine')
  })
  add('os_gpu_stats', 'Solo statistiche hardware della scheda video NVIDIA (preferenza RTX 5070), temperatura in Celsius, VRAM usata/totale in MiB, utilizzo GPU, CPU e RAM in percentuale', {})
  add('os_audio_mixer', 'Solo volume audio e muto di app (process) o master. Ometti level, delta e mute per leggere.', {
    mute: { type: 'boolean', description: 'true silenzia, false riattiva' },
    process,
    level,
    delta: num('Variazione percentuale', -100, 100)
  })
  add('os_brightness', 'Leggi o imposta luminosità', { monitor, level })
  add('os_media_key', 'Controlli multimediali Windows', {
    action: choice('play_pause next previous mute')
  })
  add(
    'os_power',
    'Energia Windows, ritardo opzionale in secondi',
    {
      action: choice('shutdown restart lock sleep cancel'),
      seconds: num('Ritardo', 0, 31536000)
    },
    async (a, s) => {
      if (a.seconds && ['lock', 'sleep'].includes(a.action))
        return watch.manage({
          action: 'add',
          kind: 'schedule',
          seconds: a.seconds,
          effect: a.action,
          once: true
        })
      if (a.action === 'cancel') return watch.cancelPower()
      return invoke('os_power', a, s)
    }
  )
  add(
    'os_watch_rule',
    'Regole residenti. file sposta per estensioni, process attende uscita, network attende traffico basso dopo attività, resource soglia alta, schedule intervallo o orario HH:mm.',
    {
      action: choice('add list delete'),
      id: str('ID regola'),
      kind: choice('file process network resource schedule', false),
      folder: str('Cartella assoluta'),
      destination: str('Cartella destinazione'),
      extensions: str('Es. .stl,.3mf,.zip'),
      process,
      metric: choice('temperature vram utilization cpu ram', false),
      threshold: num('°C, MiB, %, o byte/s'),
      seconds: num('Intervallo o durata inattività', 1, 31536000),
      time: str('HH:mm locale'),
      message: str('Avviso'),
      once: { type: 'boolean', description: 'Una volta' },
      effect: choice('notify shutdown restart lock sleep', false)
    },
    async (a) => watch.manage(a)
  )
  registerBrowser(registry, invoke)
}
