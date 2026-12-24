// Instradamento vocale: Vosk resta per wake word e fine frase, Whisper è il
// trascrittore principale in italiano con ripiego immediato su Vosk.
import { correctItalianTranscript } from '../shared/voice-text'

export interface VoiceRouterEvent {
  type: 'said' | 'empty'
  text?: string
  engine?: 'whisper' | 'vosk'
  fallback?: boolean
}

export interface VoiceRouterOptions {
  transcribe?: (pcm: Buffer, signal: AbortSignal) => Promise<string | null>
  available?: () => Promise<boolean>
  correct?: (text: string) => string
  sampleRate?: number
  maxSeconds?: number
  minMs?: number
}

export class VoiceRouter {
  mode = 'off'
  private pending?: AbortController
  private chunks: Buffer[] = []
  private bytes = 0
  private readonly sampleRate: number
  private readonly maxSeconds: number
  private readonly minMs: number
  private readonly correct: (text: string) => string

  constructor(private options: VoiceRouterOptions = {}) {
    this.sampleRate = options.sampleRate || 16000
    this.maxSeconds = Math.min(30, Math.max(4, options.maxSeconds || 20))
    this.minMs = Math.max(100, options.minMs || 250)
    this.correct = options.correct || correctItalianTranscript
  }

  /** Imposta la modalità corrente replicando quella del worker Vosk. */
  setMode(mode: string) {
    if (!['command', 'wake', 'off', 'finish'].includes(mode)) return
    if (mode !== 'finish') {
      this.pending?.abort()
      this.clear()
    }
    this.mode = mode
  }

  clear() {
    this.chunks = []
    this.bytes = 0
  }

  /** Accumula PCM 16-bit solo durante un comando vocale. */
  addAudio(chunk: Uint8Array | Buffer) {
    if (!(chunk instanceof Uint8Array) || !['command', 'finish'].includes(this.mode)) return
    const maxBytes = this.sampleRate * 2 * this.maxSeconds
    const remaining = maxBytes - this.bytes
    if (remaining <= 0) return
    const buf = Buffer.from(chunk as Uint8Array)
    const slice = buf.length > remaining ? buf.subarray(0, remaining) : buf
    if (!slice.length) return
    this.chunks.push(Buffer.from(slice))
    this.bytes += slice.length
  }

  audioMs() {
    return Math.round((this.bytes / 2 / this.sampleRate) * 1000)
  }

  private async whisper(pcm: Buffer, signal: AbortSignal): Promise<string> {
    if (!this.options.transcribe) return ''
    try {
      if (this.options.available && !(await this.options.available())) return ''
      signal.throwIfAborted()
      const text = await this.options.transcribe(pcm,signal)
      return this.correct(String(text || '').trim())
    } catch {
      return ''
    }
  }

  /**
   * Conclusione di un comando vocale (Vosk ha rilevato la fine frase o il timeout).
   * Prova Whisper sul PCM registrato, poi ripiega sulla trascrizione Vosk.
   */
  async finalize(workerEvent: { type: 'said' | 'empty'; text?: string }): Promise<VoiceRouterEvent> {
    const minBytes = Math.round((this.sampleRate * 2 * this.minMs) / 1000)
    const pcm = this.bytes >= minBytes ? Buffer.concat(this.chunks, this.bytes) : null
    const fallbackText = workerEvent.type === 'said' ? String(workerEvent.text || '').trim() : ''
    this.clear()
    this.mode = 'off'
    this.pending?.abort()
    if (pcm) {
      const current = this.pending = new AbortController()
      const text = await this.whisper(pcm,current.signal)
      if (this.pending === current) this.pending = undefined
      if (current.signal.aborted) return {type:'empty'}
      if (text) return { type: 'said', text, engine: 'whisper' }
    }
    const fallback = this.correct(fallbackText)
    if (fallback) return { type: 'said', text: fallback, engine: 'vosk', fallback: true }
    return { type: 'empty' }
  }
}
