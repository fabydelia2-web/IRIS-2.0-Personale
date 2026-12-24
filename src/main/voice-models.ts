import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import yauzl from 'yauzl'

export { complete as voiceModelComplete }

function complete(root: string, lang: string) {
  return ['am/final.mdl', 'conf/model.conf', 'graph/HCLr.fst'].every((file) =>
    fs.existsSync(path.join(root, lang, file))
  )
}

export function voiceModelError(root: string) {
  const missing = ['it', 'en'].filter((lang) => !fs.existsSync(path.join(root, lang)))
  return missing.length
    ? 'Modello vocale mancante (' + missing.join(', ') + '). Inserisci i modelli Vosk nelle cartelle: ' + missing.map((lang) => path.join(root, lang)).join(' e ') + '.'
    : ''
}

export const VOSK_MODELS = [
  {
    lang: 'it',
    label: 'Italiano · Vosk small 0.22',
    zipRoot: 'vosk-model-small-it-0.22',
    url: 'https://alphacephei.com/vosk/models/vosk-model-small-it-0.22.zip',
    size: 49665141,
    sha256: '9ec65e75861d1c6c2e457cccd932705340dcdf233f5b239f00733b4de0bf3267'
  },
  {
    lang: 'en',
    label: 'English · Vosk small US 0.15',
    zipRoot: 'vosk-model-small-en-us-0.15',
    url: 'https://alphacephei.com/vosk/models/vosk-model-small-en-us-0.15.zip',
    size: 41205931,
    sha256: '30f26242c4eb449f948e42cb302dd7a686cb29a3423a8367f99ff41780942498'
  }
] as const

export function voiceModelsStatus(root: string) {
  return {
    root,
    languages: VOSK_MODELS.map((model) => ({
      lang: model.lang,
      label: model.label,
      size: model.size,
      installed: complete(root, model.lang)
    }))
  }
}

function download(url: string, max: number, signal: AbortSignal, progress: (s: string) => void) {
  return fetch(url, { signal, redirect: 'follow' }).then(async (res) => {
    if (!res.ok || !res.body) throw Error('Download modello vocale: HTTP ' + res.status)
    const chunks: Buffer[] = []
    let size = 0
    let last = 0
    for await (const chunk of res.body as any) {
      size += chunk.length
      if (size > max) throw Error('Download modello vocale oltre il limite consentito.')
      chunks.push(Buffer.from(chunk))
      if (Date.now() - last > 750) {
        last = Date.now()
        progress('Scaricati ' + Math.round(size / 1024 / 1024) + ' MB')
      }
    }
    return Buffer.concat(chunks)
  })
}

export function extractVosk(bytes: Buffer, zipRoot: string, destination: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const expected = zipRoot.replace(/\/+$/, '') + '/'
    yauzl.fromBuffer(bytes, { lazyEntries: true }, (error, zip) => {
      if (error || !zip) return reject(error || Error('ZIP modello vocale non valido'))
      let total = 0
      let count = 0
      let ended = false
      const fail = (e: any) => {
        if (ended) return
        ended = true
        zip.close()
        reject(e)
      }
      zip.on('error', fail)
      zip.on('end', () => {
        ended = true
        resolve()
      })
      zip.on('entry', (entry) => {
        try {
          const name = entry.fileName.replace(/\\/g, '/')
          const mode = (entry.externalFileAttributes >>> 16) & 0xf000
          if (!name.startsWith(expected) || name.includes(':') || mode === 0xa000)
            throw Error('Archivio modello vocale non consentito.')
          const relative = name.slice(expected.length)
          const file = path.resolve(destination, relative)
          if (!file.startsWith(path.resolve(destination) + path.sep) && file !== path.resolve(destination))
            throw Error('Archivio modello vocale non consentito.')
          total += entry.uncompressedSize
          if (++count > 2000 || total > 160 * 1024 * 1024)
            throw Error('Archivio modello vocale oltre i limiti consentiti.')
          if (/\/$/.test(name)) {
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
  })
}

const installing = new Set<string>()

export async function installVoiceModel(
  lang: string,
  root: string,
  progress: (s: string) => void = () => {}
) {
  const model = VOSK_MODELS.find((item) => item.lang === lang)
  if (!model) throw Error('Modello vocale non riconosciuto.')
  if (installing.has(lang)) throw Error('Download modello vocale già in corso.')
  const destination = path.join(root, lang)
  if (complete(root, lang)) throw Error('Modello vocale già installato.')
  installing.add(lang)
  fs.mkdirSync(root, { recursive: true })
  const staging = fs.mkdtempSync(path.join(root, '.download-'))
  try {
    const bytes = await download(model.url, 80e6, AbortSignal.timeout(300000), progress)
    if (bytes.length !== model.size) throw Error('Dimensione modello vocale non valida.')
    const digest = createHash('sha256').update(bytes).digest('hex')
    if (digest !== model.sha256) throw Error('Integrità modello vocale non valida: download non installato.')
    progress('Estrazione modello vocale…')
    await extractVosk(bytes, model.zipRoot, staging)
    if (!complete(staging, '.')) {
      const nested = path.join(staging, model.zipRoot)
      if (!fs.existsSync(nested)) throw Error('Struttura modello vocale non valida.')
      fs.renameSync(nested, path.join(staging, 'ready'))
    }
    const ready = fs.existsSync(path.join(staging, 'ready')) ? path.join(staging, 'ready') : staging
    fs.rmSync(destination, { recursive: true, force: true })
    fs.renameSync(ready, destination)
    progress('Modello vocale installato.')
    return voiceModelsStatus(root)
  } finally {
    installing.delete(lang)
    fs.rmSync(staging, { recursive: true, force: true })
  }
}
