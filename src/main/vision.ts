// Real-time screen understanding (phase 1): periodic capture, perceptual change detection,
// active-window awareness, OCR only when the screen actually changes, and privacy masking.
// The heavy semantic reasoning is delegated to the local model with the OCR text as context.
// Pure core (no Electron imports) so it can be unit-tested.

export interface VisionFrame {
  /** base64 JPEG of the captured display */
  image: string
  /** optional low-resolution luminance signature for cheap change detection */
  signature?: number[]
}

export interface VisionDeps {
  capture: () => Promise<VisionFrame>
  activeWindow: () => Promise<{ title: string; process: string }>
  ocr: (imageBase64: string) => Promise<string>
  analyze?: (imageBase64: string, text: string, window: { title: string; process: string }, signal:AbortSignal) => Promise<string>
  onUpdate?: (state: VisionState) => void
  onChange?: (text: string, state: VisionState) => void
  intervalMs?: number
  displayId?: string
  now?: () => number
  /** optional user list of extra private applications (process names lower-case) */
  privateApps?: string[]
  /** ignore these processes (typically IRIS itself) */
  selfApps?: string[]
  /** true while the app is hidden in the tray or minimized: skip capture entirely */
  paused?: () => boolean
}

export interface VisionState {
  running: boolean
  active: boolean
  private: boolean
  reason: string
  window: { title: string; process: string }
  lastText: string
  lastScanAt: number
  lastChangeAt: number
  scans: number
  skipped: number
  intervalMs: number
  displayId: string
  targetId: string
  targetTitle: string
  visualSummary: string
}

const PRIVATE_TITLE =
  /(password|parola d['’]?ordine|gestione password|password manager|keepass|bitwarden|1password|dashlane|keeper|inprivate|incognito|modalità privata|privata navigazione|home banking|banca online|paypal|postepay|spid|cieid|accesso con credenziali|autenticazione a due fattori|recovery codes|codici di recupero|sign[ -]?in|log[ -]?in|accesso account|windows hello|schermata di blocco|lock screen|authentication|autenticazione|microsoft account|google account)/i
const PRIVATE_APP =
  /^(keepass|keepassxc|bitwarden|1password|dashlane|keeper|lastpass|enpass|protonpass|authenticator|robobrowser|banking)/i

export function isPrivateContext(info: { title?: string; process?: string }, extra: string[] = []): boolean {
  const title = String(info?.title || '')
  const process = String(info?.process || '').toLowerCase().replace(/\.exe$/i, '')
  if (!title && !process) return false
  if (PRIVATE_APP.test(process) || PRIVATE_TITLE.test(title)) return true
  const lower = process.toLowerCase()
  return extra.some((x) => x && lower === String(x).toLowerCase().replace(/\.exe$/i, ''))
}

/** Fraction (0..1) of sampled cells whose luminance changed beyond tolerance. */
export function signatureDiff(a?: number[], b?: number[], tolerance = 14): number {
  if (!a || !b || a.length !== b.length || !a.length) return 1
  let changed = 0
  for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > tolerance) changed++
  return changed / a.length
}

export function luminanceSignature(rgba: Uint8Array | Uint8ClampedArray, width: number, height: number, grid = 16): number[] {
  const out: number[] = []
  const cw = Math.max(1, Math.floor(width / grid)),
    ch = Math.max(1, Math.floor(height / grid))
  for (let gy = 0; gy < grid; gy++) {
    for (let gx = 0; gx < grid; gx++) {
      let sum = 0,
        n = 0
      const x0 = gx * cw,
        y0 = gy * ch,
        x1 = Math.min(width, x0 + cw),
        y1 = Math.min(height, y0 + ch)
      for (let y = y0; y < y1; y += Math.max(1, Math.floor(ch / 4))) {
        for (let x = x0; x < x1; x += Math.max(1, Math.floor(cw / 4))) {
          const i = (y * width + x) * 4
          sum += 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2]
          n++
        }
      }
      out.push(n ? Math.round(sum / n) : 0)
    }
  }
  return out
}

export class VisionService {
  state: VisionState
  private controller?:AbortController
  setIntervalMs(ms:number) {
    if(this.deps.intervalMs!==ms) {
      this.deps.intervalMs=ms
      this.state.intervalMs=ms
    }
  }
  private clearFrame() {
    this.controller?.abort()
    this.lastSignature=undefined
    this.state.lastText=''
    this.state.visualSummary=''
  }
  private timer: any
  private running = false
  private busy = false
  private lastSignature: number[] | undefined
  private generation = 0
  constructor(private deps: VisionDeps) {
    this.state = {
      running: false,
      active: false,
      private: false,
      reason: 'Spenta',
      window: { title: '', process: '' },
      lastText: '',
      lastScanAt: 0,
      lastChangeAt: 0,
      scans: 0,
      skipped: 0,
      intervalMs: deps.intervalMs || 3500,
      displayId: deps.displayId || '',
      targetId: '',
      targetTitle: '',
      visualSummary: ''
    }
  }
  private emit() {
    try {
      this.deps.onUpdate?.({ ...this.state })
    } catch {}
  }
  start() {
    if (this.running) return this.status()
    this.running = true
    this.generation++
    this.lastSignature = undefined
    this.state = { ...this.state, running: true, active: true, private: false, reason: 'Avvio osservazione…' }
    this.emit()
    const tick = async () => {
      const gen = this.generation
      if (!this.running || gen !== this.generation) return
      if (!this.deps.paused?.()) await this.scanOnce()
      if (this.running && gen === this.generation) this.timer = setTimeout(tick, this.state.intervalMs)
    }
    tick().catch(() => {})
    return this.status()
  }
  stop(reason = 'Disattivata dall’utente') {
    this.running = false
    this.clearFrame()
    this.generation++
    clearTimeout(this.timer)
    this.timer = undefined
    this.state = { ...this.state, running: false, active: false, private: false, reason, window: { title: '', process: '' } }
    this.emit()
    return this.status()
  }
  status(): VisionState {
    return { ...this.state }
  }
  private async scanOnce() {
    if (this.busy) return
    this.busy = true
    const {signal}=this.controller=new AbortController()
    const now = this.deps.now || Date.now
    try {
      const info = await this.deps.activeWindow().catch(() => ({ title: '', process: '' }))
      signal.throwIfAborted()
      const win = this.state.targetId ? { title: this.state.targetTitle || info.title || '', process: info.process || '' } : { title: info.title || '', process: info.process || '' }
      const self = (this.deps.selfApps || ['iris 2.0 personale.exe', 'electron.exe']).map((x) => x.toLowerCase())
      const isSelf = !!win.process && self.includes(win.process.toLowerCase())
      const priv = !isSelf && isPrivateContext(win, this.deps.privateApps || [])
      if (priv || isPrivateContext(info,this.deps.privateApps||[]) || (!info.title && !info.process)) {
        this.clearFrame()
        this.state = {
          ...this.state,
          private: true,
          active: false,
          reason: 'Contesto privato o sensibile: acquisizione sospesa.',
          window: win,
          skipped: this.state.skipped + 1
        }
        this.emit()
        return
      }
      if (isSelf && win.title) {
        this.clearFrame()
        // Observing our own window is meaningless and would echo OCR of the chat.
        this.state = { ...this.state, private: false, active: false, reason: 'IRIS è in primo piano: attendo un’altra finestra.', window: win, skipped: this.state.skipped + 1 }
        this.emit()
        return
      }
      const frame = await this.deps.capture()
      signal.throwIfAborted()
      const diff = this.lastSignature ? signatureDiff(this.lastSignature, frame.signature) : 1
      const nowMs = now()
      if (diff < 0.006) {
        // Nothing significant changed: skip OCR and model work to save resources.
        this.state = {
          ...this.state,
          private: false,
          active: true,
          reason: 'Schermo invariato: nessuna nuova analisi.',
          window: win,
          skipped: this.state.skipped + 1,
          lastScanAt: nowMs,
          intervalMs: Math.min(12000, Math.max(this.deps.intervalMs || 3500, this.state.intervalMs + 1000))
        }
        this.emit()
        return
      }
      const text = (await this.deps.ocr(frame.image)).trim()
      signal.throwIfAborted()
      let visualSummary = ''
      if (this.deps.analyze) {
        try { visualSummary = (await this.deps.analyze(frame.image, text, win, signal)).slice(0, 900) } catch { visualSummary = '' }
      }
      signal.throwIfAborted()
      this.lastSignature = frame.signature
      const changed = text !== this.state.lastText
      this.state = {
        ...this.state,
        private: false,
        active: true,
        reason: changed ? 'Nuovo contenuto analizzato sul PC.' : 'Modifica grafica senza nuovo testo.',
        window: win,
        lastText: text,
        visualSummary,
        lastScanAt: nowMs,
        lastChangeAt: changed ? nowMs : this.state.lastChangeAt,
        scans: this.state.scans + 1,
        intervalMs: this.deps.intervalMs || 3500
      }
      this.emit()
      if (changed) {
        try {
          this.deps.onChange?.(text, this.status())
        } catch {}
      }
    } catch (e: any) {
      if(signal.aborted)return
      this.clearFrame()
      this.state = { ...this.state, active:false, reason: 'Osservazione non riuscita: ' + String(e?.message || e).slice(0, 140), lastScanAt: now() }
      this.emit()
    } finally {
      this.busy = false
    }
  }
  /** Used by unit tests to run one cycle deterministically. */
  async scanNow() {
    await this.scanOnce()
    return this.status()
  }
  setDisplay(id: string) { this.clearFrame();this.deps.displayId = String(id || ''); this.lastSignature = undefined; this.state = { ...this.state, displayId: this.deps.displayId }; this.emit(); return this.status() }
  setTarget(id: string, title = '') { this.clearFrame();this.state = { ...this.state, targetId: String(id || ''), targetTitle: String(title || '').slice(0,240) }; this.lastSignature = undefined; this.emit(); return this.status() }
}
