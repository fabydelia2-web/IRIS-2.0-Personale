import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { createHash } from 'node:crypto'
import { spawn } from 'node:child_process'
import yauzl from 'yauzl'

export const PIPER_RELEASE =
  'https://github.com/rhasspy/piper/releases/download/2023.11.14-2/piper_windows_amd64.zip'
// Match the native 2023 runtime: main now contains newer Paola weights with multi-codepoint phonemes.
export const PIPER_VOICE_REVISION = 'v1.0.0'
export const PIPER_VOICES = [
  {
    id: 'it_IT-paola-medium',
    label: 'Paola · qualità media',
    folder: 'it/it_IT/paola/medium',
    size: 63511038,
    hashes: ['3a44e73b12ca5d0c21a72e388b5847c8', 'cd471a3757c88a7a4baee6207248b5d5']
  },
  {
    id: 'it_IT-riccardo-x_low',
    label: 'Riccardo · leggero',
    folder: 'it/it_IT/riccardo/x_low',
    size: 28130791,
    hashes: ['2c564b67f6bfaf3ad02d28ab528929b8', 'ed24cd550b79acbdc337e519849e9636']
  }
]
export type PiperSettings = { voice: string; speed: number; pitch: number }
export const piperDefaults = (): PiperSettings => ({
  voice: PIPER_VOICES[0].id,
  speed: 1,
  pitch: 0
})
export function readPiperSettings(raw: any): PiperSettings {
  return {
    voice: PIPER_VOICES.some((v) => v.id === raw?.voice) ? raw.voice : PIPER_VOICES[0].id,
    speed: Number.isFinite(raw?.speed) ? Math.max(0.65, Math.min(1.5, raw.speed)) : 1,
    pitch: Number.isFinite(raw?.pitch) ? Math.max(-3, Math.min(3, raw.pitch)) : 0
  }
}
const rootPath = () => process.env.IRIS_VOICE_DIR || 'C:\\IRIS\\Voce'
export function piperPaths(voice: string, root = rootPath()) {
  if (!PIPER_VOICES.some((v) => v.id === voice)) throw Error('Voce Piper non riconosciuta.')
  const managed = path.join(root, 'voices', PIPER_VOICE_REVISION, voice, voice + '.onnx')
  const model =
    process.env.IRIS_PIPER_MODEL && voice === PIPER_VOICES[0].id
      ? process.env.IRIS_PIPER_MODEL
      : fs.existsSync(managed)
        ? managed
        : path.join(root, voice + '.onnx')
  const binary = [
    process.env.IRIS_PIPER_EXE,
    path.join(root, 'runtime', 'piper', 'piper.exe'),
    path.join(root, 'piper', 'piper.exe'),
    path.join(root, 'piper.exe')
  ].find((p) => p && fs.existsSync(p))
  let nativeCompatible = false
  try {
    const config = JSON.parse(fs.readFileSync(model + '.json', 'utf8'))
    nativeCompatible =
      !!config.phoneme_id_map && Object.keys(config.phoneme_id_map).every((k) => [...k].length === 1)
  } catch {}
  const exe = nativeCompatible ? binary : undefined
  const python = [process.env.IRIS_PIPER_PYTHON, path.join(root, 'python', 'Scripts', 'python.exe')].find(
    (p) => p && fs.existsSync(p)
  )
  return {
    model,
    exe,
    python,
    nativeCompatible,
    runtimeInstalled: !!binary,
    ready: !!(exe || python) && fs.existsSync(model) && fs.existsSync(model + '.json')
  }
}
export function piperStatus(root = rootPath()) {
  return {
    root,
    release: PIPER_RELEASE,
    busy: installing,
    voices: PIPER_VOICES.map((v) => {
      const p = piperPaths(v.id, root)
      return {
        ...v,
        installed: fs.existsSync(p.model) && fs.existsSync(p.model + '.json'),
        nativeCompatible: p.nativeCompatible,
        ready: p.ready,
        runtime: p.exe ? 'piper.exe' : p.python ? 'Python locale' : 'assente'
      }
    })
  }
}
export function verifyPiperBytes(bytes: Buffer, digest: string, algorithm = 'md5') {
  if (createHash(algorithm).update(bytes).digest('hex') !== digest.toLowerCase())
    throw Error('Integrità Piper non valida: download non installato.')
}
async function download(url: string, max: number, signal: AbortSignal, progress: (s: string) => void) {
  const res = await fetch(url, { signal, redirect: 'follow' })
  if (!res.ok || !res.body) throw Error('Download Piper: HTTP ' + res.status)
  const chunks: Buffer[] = []
  let size = 0,
    last = 0
  for await (const chunk of res.body as any) {
    size += chunk.length
    if (size > max) throw Error('Download Piper oltre il limite consentito.')
    chunks.push(Buffer.from(chunk))
    if (Date.now() - last > 750) {
      last = Date.now()
      progress('Scaricati ' + Math.round(size / 1024 / 1024) + ' MB')
    }
  }
  return Buffer.concat(chunks)
}
/** Extract only regular entries under a fresh staging directory, with size and traversal limits. */
export function extractPiper(bytes: Buffer, destination: string): Promise<void> {
  return new Promise((resolve, reject) =>
    yauzl.fromBuffer(bytes, { lazyEntries: true }, (error, zip) => {
      if (error || !zip) return reject(error || Error('ZIP non valido'))
      let total = 0
      const fail = (e: any) => {
        zip.close()
        reject(e)
      }
      zip.on('error', fail)
      zip.on('end', resolve)
      zip.on('entry', async (entry) => {
        try {
          const file = path.resolve(destination, entry.fileName)
          const mode = (entry.externalFileAttributes >>> 16) & 0xf000
          total += entry.uncompressedSize
          if (
            !file.startsWith(path.resolve(destination) + path.sep) ||
            /[:\\]/.test(entry.fileName) ||
            mode === 0xa000 ||
            total > 180 * 1024 * 1024
          )
            throw Error('Archivio Piper non consentito.')
          if (/\/$/.test(entry.fileName)) {
            fs.mkdirSync(file, { recursive: true })
            zip.readEntry()
            return
          }
          fs.mkdirSync(path.dirname(file), { recursive: true })
          zip.openReadStream(entry, (err, stream) => {
            if (err || !stream) return fail(err)
            const out = fs.createWriteStream(file, { flags: 'wx' })
            stream.on('error', fail)
            out.on('error', fail)
            out.on('finish', () => zip.readEntry())
            stream.pipe(out)
          })
        } catch (e) {
          fail(e)
        }
      })
      zip.readEntry()
    })
  )
}
let installing = false
/** Invoked exclusively after the user presses the guided download button. No remote URLs from IPC. */
export async function installPiper(
  request: { component: string; verify?: boolean; sha256?: string },
  progress: (s: string) => void = () => {}
) {
  if (installing) throw Error('Download Piper già in corso.')
  const voice = PIPER_VOICES.find((v) => v.id === request?.component)
  if (!voice && request?.component !== 'runtime') throw Error('Componente Piper non riconosciuto.')
  if (request.sha256 && !/^[a-f0-9]{64}$/i.test(request.sha256))
    throw Error('SHA-256 deve contenere 64 cifre esadecimali.')
  const root = rootPath()
  fs.mkdirSync(root, { recursive: true })
  const staging = fs.mkdtempSync(path.join(root, '.download-'))
  installing = true
  const signal = AbortSignal.timeout(240000)
  try {
    if (voice) {
      const dest = path.join(root, 'voices', PIPER_VOICE_REVISION, voice.id)
      if (fs.existsSync(dest)) throw Error('Voce già installata nel gestore.')
      for (const [i, suffix] of ['.onnx', '.onnx.json', 'MODEL_CARD'].entries()) {
        const remote = suffix === 'MODEL_CARD' ? suffix : voice.id + suffix
        const bytes = await download(
          'https://huggingface.co/rhasspy/piper-voices/resolve/' +
            PIPER_VOICE_REVISION +
            '/' +
            voice.folder +
            '/' +
            remote,
          i === 0 ? 90e6 : 100000,
          signal,
          progress
        )
        if (i === 0 && bytes.length !== voice.size) throw Error('Dimensione modello Piper non valida.')
        if (i < 2 && request.verify !== false) verifyPiperBytes(bytes, voice.hashes[i])
        if (i === 0 && request.sha256) verifyPiperBytes(bytes, request.sha256, 'sha256')
        if (i === 1 && !JSON.parse(bytes.toString()).audio?.sample_rate)
          throw Error('Configurazione Piper non valida.')
        fs.writeFileSync(path.join(staging, remote), bytes)
      }
      fs.mkdirSync(path.dirname(dest), { recursive: true })
      fs.renameSync(staging, dest)
    } else {
      const dest = path.join(root, 'runtime')
      if (fs.existsSync(dest)) throw Error('Runtime gestito già presente.')
      const bytes = await download(PIPER_RELEASE, 30e6, signal, progress)
      if (bytes.length !== 22477236) throw Error('Dimensione runtime Piper inattesa.')
      if (request.sha256) verifyPiperBytes(bytes, request.sha256, 'sha256')
      await extractPiper(bytes, staging)
      if (!fs.existsSync(path.join(staging, 'piper', 'piper.exe')))
        throw Error('piper.exe assente nello ZIP.')
      fs.writeFileSync(
        path.join(staging, 'download.json'),
        JSON.stringify({
          source: PIPER_RELEASE,
          sha256: createHash('sha256').update(bytes).digest('hex'),
          verifiedAgainstUserHash: !!request.sha256
        })
      )
      fs.renameSync(staging, dest)
    }
    progress('Installazione Piper completata.')
    return { ...piperStatus(root), busy: false }
  } finally {
    fs.rmSync(staging, { recursive: true, force: true })
    installing = false
  }
}
/** Piper has no native pitch control: shift WAV sample rate and compensate duration in length_scale. */
export function pitchWav(bytes: Buffer, semitones: number) {
  if (bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WAVE')
    throw Error('Audio Piper non valido.')
  const out = Buffer.from(bytes)
  for (let at = 12; at + 8 <= out.length;) {
    const size = out.readUInt32LE(at + 4)
    if (at + 8 + size > out.length) throw Error('WAV Piper troncato.')
    if (out.toString('ascii', at, at + 4) === 'fmt ' && size >= 16) {
      const rate = Math.round(out.readUInt32LE(at + 12) * 2 ** (semitones / 12))
      out.writeUInt32LE(rate, at + 12)
      out.writeUInt32LE(rate * out.readUInt16LE(at + 20), at + 16)
      return out
    }
    at += 8 + size + (size % 2)
  }
  throw Error('Formato WAV Piper mancante.')
}
export async function piperSpeech(
  text: string,
  rate: number,
  settings = piperDefaults(),
  signal?: AbortSignal
): Promise<Buffer> {
  signal?.throwIfAborted()
  const cfg = readPiperSettings(settings),
    p = piperPaths(cfg.voice)
  if (!p.ready) throw Error('Piper non installato: uso SAPI.')
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'iris-piper-')),
    file = path.join(folder, 'speech.wav')
  const scale = 2 ** (cfg.pitch / 12) / (cfg.speed * Math.max(0.65, Math.min(1.5, 1 + rate * 0.07)))
  const python =
    'from piper_tts import PiperVoice,SynthesisConfig\nimport sys,wave\nv=PiperVoice.load(sys.argv[1])\nwith wave.open(sys.argv[2],"wb") as w:\n v.synthesize_wav(sys.stdin.buffer.read().decode("utf8"),w,syn_config=SynthesisConfig(length_scale=float(sys.argv[3])))'
  try {
    await new Promise<void>((resolve, reject) => {
      const child = spawn(
        p.exe || p.python!,
        p.exe
          ? [
              '--model',
              p.model,
              '--output_file',
              file,
              '--length_scale',
              String(scale),
              '--sentence_silence',
              '0.12'
            ]
          : ['-I', '-c', python, p.model, file, String(scale)],
        {
          windowsHide: true,
          signal,
          timeout: 15000,
          cwd: p.exe ? path.dirname(p.exe) : folder
        }
      )
      child.stdout.resume()
      child.stderr.resume()
      child.stdin.on('error', () => {})
      let failure: Error | undefined
      child.once('error', (error) => {
        failure = error
      })
      child.once('close', (code) =>
        failure ? reject(failure) : code === 0 ? resolve() : reject(Error('Piper non ha generato audio.'))
      )
      child.stdin.end(text + '\n', 'utf8')
    })
    signal?.throwIfAborted()
    if (fs.statSync(file).size > 24e6) throw Error('Audio Piper troppo grande.')
    return pitchWav(fs.readFileSync(file), cfg.pitch)
  } finally {
    fs.rmSync(folder, { recursive: true, force: true })
  }
}
