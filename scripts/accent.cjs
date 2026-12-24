const vosk = require('vosk-koffi')
const path = require('node:path')
const { speak } = require('../dist/speech-test.cjs')
vosk.setLogLevel(-1)
const model = (lang) => new vosk.Model(path.resolve('models', lang))
const models = { en: model('en'), it: model('it') }
const { WakeDetector } = require('../src/main/wake.cjs')
const detector = new WakeDetector(vosk, models.en, models.it)
const lines = [
  ['Hey Iris', 'en-US'],
  ['Hey Iris'],
  ['Ehi Iris'],
  ['Ehi Airis'],
  ['Ehi Iris', undefined, -2],
  ['Ehi Iris', undefined, 2],
  ['Ehi Ires'],
  ['Iris'],
  ['Ehi'],
  ['Ehi, come stai?'],
  ['Buon pomeriggio'],
  ['Ieri sì'],
  ['Ehi, chi sei?'],
  ['Ehi Siri'],
  ['Ehi, apri'],
  ['Dimmi che ore sono'],
  ['IRIS AI'],
  ['Che tempo farà domani'],
  ['Ehi, grazie']
]
async function demo([text, lang = 'it-IT', rate = 0]) {
  const wav = Buffer.from(await speak(text, rate, lang), 'base64')
  const sampleRate = wav.readUInt32LE(24),
    pcm = wav.subarray(wav.indexOf('data') + 8)
  const n = Math.floor(((pcm.length / 2) * 16000) / sampleRate),
    out = Buffer.alloc(10000 + 2 * n + 46000)
  for (let i = 0; i < n; i++)
    out.writeInt16LE(pcm.readInt16LE(2 * Math.floor((i * sampleRate) / 16000)), 10000 + 2 * i)
  detector.reset()
  for (let i = 0; i < out.length; i += 4096) if (detector.accept(out.subarray(i, i + 4096))) return true
  return false
}
;(async () => {
  const results = []
  for (let i = 0; i < lines.length; i += 3)
    results.push(...(await Promise.all(lines.slice(i, i + 3).map(demo))))
  detector.free()
  Object.values(models).forEach((m) => m.free())
  let errors = 0
  for (const [i, result] of results.entries()) {
    const passed = i < 7 === result
    if (!passed) errors++
    console.log(
      passed ? 'OK' : 'ERRORE',
      ...lines[i].map((x) => x ?? 'it-IT'),
      result ? 'ATTIVA' : 'IGNORA'
    )
  }
  console.log(results.length - errors, '/', results.length)
  if (errors) process.exitCode = 1
})().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
