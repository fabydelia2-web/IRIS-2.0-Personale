// Riconoscimento vocale italiano ad alta precisione con faster-whisper locale.
// Il modello gira solo sul PC: nessun audio viene inviato a servizi esterni.
import { spawn } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

export const WHISPER_SCRIPT = String.raw`
import json, logging, sys
logging.disable(logging.CRITICAL)
try:
    sys.stdout.reconfigure(encoding='utf-8')
except Exception:
    pass
def run():
    model_name, device, compute, lang, wav = sys.argv[1:6]
    from faster_whisper import WhisperModel
    attempts = [(device, compute)] if device != 'auto' else [('cuda', 'float16'), ('cpu', 'int8')]
    last = None
    for dev, comp in attempts:
        try:
            model = WhisperModel(model_name, device=dev, compute_type=comp)
            segments, info = model.transcribe(wav, language=(lang or 'it'), beam_size=5, condition_on_previous_text=False)
            text = ' '.join((s.text or '').strip() for s in segments).strip()
            print(json.dumps({'ok': True, 'text': text, 'engine': 'faster-whisper', 'model': model_name, 'device': dev, 'language': getattr(info, 'language', lang or 'it')}, ensure_ascii=False))
            return
        except Exception as exc:
            last = exc
    print(json.dumps({'ok': False, 'error': str(last)[:240]}, ensure_ascii=False))
try:
    run()
except Exception as exc:
    print(json.dumps({'ok': False, 'error': str(exc)[:240]}, ensure_ascii=False))
`

export interface PcmWavOptions {
  sampleRate?: number
  channels?: number
}

/** Converte PCM 16-bit little endian in un WAV RIFF valido per Whisper. */
export function pcmToWav(pcm: Buffer | Uint8Array, options: PcmWavOptions = {}): Buffer {
  const data = Buffer.isBuffer(pcm) ? pcm : Buffer.from(pcm)
  // Mantiene i campioni interi a 16 bit.
  const even = data.length - (data.length % 2)
  const sampleRate = Math.max(8000, Math.min(96000, Math.floor(options.sampleRate || 16000)))
  const channels = Math.max(1, Math.min(2, Math.floor(options.channels || 1)))
  const header = Buffer.alloc(44)
  header.write('RIFF', 0, 'ascii')
  header.writeUInt32LE(36 + even, 4)
  header.write('WAVE', 8, 'ascii')
  header.write('fmt ', 12, 'ascii')
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(channels, 22)
  header.writeUInt32LE(sampleRate, 24)
  header.writeUInt32LE(sampleRate * channels * 2, 28)
  header.writeUInt16LE(channels * 2, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36, 'ascii')
  header.writeUInt32LE(even, 40)
  return Buffer.concat([header, data.subarray(0, even)])
}

export interface ProcessResult {
  code: number
  stdout: string
  stderr: string
}

export type ProcessRunner = (
  file: string,
  args: string[],
  opts: { timeoutMs: number; env?: NodeJS.ProcessEnv; signal?: AbortSignal }
) => Promise<ProcessResult>

export const defaultProcessRunner: ProcessRunner = (file, args, opts) =>
  new Promise((resolve) => {
    let stdout = '',
      stderr = '',
      settled = false
    const cancel = () => { try { child.kill() } catch {} }
    const done = (result: ProcessResult) => {
      if (settled) return
      settled = true
      opts.signal?.removeEventListener('abort',cancel)
      clearTimeout(timer)
      resolve(result)
    }
    const child = spawn(file, args, {
      env: { ...process.env, ...opts.env },
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe']
    })
    const timer = setTimeout(() => {
      try {
        child.kill()
      } catch {}
      done({ code: -1, stdout, stderr: stderr + '\nTimeout' })
    }, opts.timeoutMs)
    opts.signal?.addEventListener('abort',cancel,{once:true})
    if (opts.signal?.aborted) cancel()
    child.stdout?.on('data', (x) => {
      if (stdout.length < 500000) stdout += x.toString('utf8')
    })
    child.stderr?.on('data', (x) => {
      if (stderr.length < 100000) stderr += x.toString('utf8')
    })
    child.once('error', (e: any) => done({ code: -1, stdout, stderr: String(e?.message || e) }))
    child.once('close', (code) => done({ code: code ?? -1, stdout, stderr }))
  })

export function defaultPythonExe(): string {
  if (process.env.IRIS_PYTHON) return process.env.IRIS_PYTHON
  const local = process.env.LOCALAPPDATA || ''
  const preferred = local
    ? path.join(local, 'Programs', 'Python', 'Python311', 'python.exe')
    : ''
  return preferred || 'python.exe'
}

export function parseWhisperOutput(stdout: string): { ok: boolean; text?: string; error?: string; model?: string; device?: string } {
  const lines = String(stdout || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  for (let i = lines.length - 1; i >= 0; i--) {
    if (!lines[i].startsWith('{')) continue
    try {
      const parsed = JSON.parse(lines[i])
      if (parsed && typeof parsed === 'object')
        return {
          ok: parsed.ok === true,
          text: typeof parsed.text === 'string' ? parsed.text : '',
          error: typeof parsed.error === 'string' ? parsed.error : undefined,
          model: typeof parsed.model === 'string' ? parsed.model : undefined,
          device: typeof parsed.device === 'string' ? parsed.device : undefined
        }
    } catch {
      /* riga non JSON: continua */
    }
  }
  return { ok: false, error: 'Risposta Whisper non leggibile.' }
}

export interface WhisperOptions {
  python?: string
  model?: string
  language?: string
  device?: string
  compute?: string
  timeoutMs?: number
  runner?: ProcessRunner
  /** disabilita completamente Whisper (es. test o ambiente senza Python) */
  disabled?: boolean
}

export class WhisperStt {
  readonly python: string
  readonly model: string
  readonly language: string
  readonly device: string
  readonly compute: string
  readonly timeoutMs: number
  private runner: ProcessRunner
  private availability?: Promise<boolean>
  private tempDir: string

  constructor(options: WhisperOptions = {}) {
    this.python = options.python || defaultPythonExe()
    this.model = options.model || process.env.IRIS_WHISPER_MODEL || 'small'
    this.language = options.language || 'it'
    this.device = options.device || process.env.IRIS_WHISPER_DEVICE || 'auto'
    this.compute = options.compute || process.env.IRIS_WHISPER_COMPUTE || 'auto'
    this.timeoutMs = Math.max(5000, Math.min(120000, Number(options.timeoutMs) || 60000))
    this.runner = options.runner || defaultProcessRunner
    this.tempDir = path.join(os.tmpdir(), 'iris-whisper')
    if (options.disabled) this.availability = Promise.resolve(false)
  }

  /** Verifica una sola volta che faster-whisper sia importabile nell'interprete scelto. */
  available(): Promise<boolean> {
    if (!this.availability)
      this.availability = this.runner(this.python, ['-c', 'import faster_whisper, ctranslate2'], { timeoutMs: 20000 })
        .then((r) => r.code === 0)
        .catch(() => false)
    return this.availability
  }

  /** Trascrive audio PCM 16 kHz mono 16-bit; restituisce null se non disponibile. */
  async transcribePcm(pcm: Buffer | Uint8Array, signal?: AbortSignal): Promise<string | null> {
    if (signal?.aborted || !(await this.available()) || signal?.aborted) return null
    const data = Buffer.isBuffer(pcm) ? pcm : Buffer.from(pcm)
    if (data.length < 1600) return null
    await fs.mkdir(this.tempDir, { recursive: true })
    const wavPath = path.join(this.tempDir, `voce-${randomUUID()}.wav`)
    try {
      await fs.writeFile(wavPath, pcmToWav(data, { sampleRate: 16000, channels: 1 }))
      const r = await this.runner(
        this.python,
        ['-c', WHISPER_SCRIPT, this.model, this.device, this.compute, this.language, wavPath],
        { timeoutMs: this.timeoutMs, signal }
      )
      if (signal?.aborted || r.code !== 0) return null
      const parsed = parseWhisperOutput(r.stdout)
      return parsed.ok && parsed.text ? parsed.text.trim() : null
    } catch {
      return null
    } finally {
      await fs.unlink(wavPath).catch(() => {})
    }
  }
}
