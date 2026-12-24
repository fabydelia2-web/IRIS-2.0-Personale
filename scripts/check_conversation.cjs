// Explicit on-PC checks. No microphones, playback, uploads or downloads.
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const Module = require('node:module')
const assert = require('node:assert/strict')
const { buildSync } = require('esbuild')
const load = (file) => {
  const m = new Module(path.resolve(file))
  m._compile(
    buildSync({
      entryPoints: [file],
      platform: 'node',
      bundle: true,
      format: 'cjs',
      write: false,
      external: ['electron', 'koffi', 'vosk-koffi', 'unpdf']
    }).outputFiles[0].text,
    path.resolve(file)
  )
  return m.exports
}
async function main() {
  const piper = load('src/main/piper.ts'),
    tts = load('src/main/tts.ts'),
    sapi = load('src/main/speech.ts')
  const records = []
  for (const voice of piper.PIPER_VOICES) {
    assert.ok(piper.piperPaths(voice.id).exe, 'piper.exe e voce compatibile richiesti')
    for (const [speed, pitch] of [
      [1, 0],
      [1.2, 2]
    ]) {
      const start = Date.now()
      const wav = await piper.piperSpeech('Sono IRIS. La scheda grafica è pronta e il sistema risponde.', 0, {
        voice: voice.id,
        speed,
        pitch
      })
      assert.equal(wav.toString('ascii', 0, 4), 'RIFF')
      assert.ok(wav.length > 10000)
      fs.writeFileSync(path.join('qa', voice.id + '-' + speed + '-' + pitch + '.wav'), wav)
      records.push({
        voice: voice.id,
        speed,
        pitch,
        bytes: wav.length,
        ms: Date.now() - start
      })
    }
  }
  const original = Object.fromEntries(
    ['IRIS_VOICE_DIR', 'IRIS_PIPER_MODEL', 'IRIS_PIPER_EXE', 'IRIS_PIPER_PYTHON'].map((k) => [
      k,
      process.env[k]
    ])
  )
  const missing = fs.mkdtempSync(path.join(os.tmpdir(), 'iris-sapi-fallback-'))
  const notices = []
  try {
    process.env.IRIS_VOICE_DIR = missing
    for (const k of ['IRIS_PIPER_MODEL', 'IRIS_PIPER_EXE', 'IRIS_PIPER_PYTHON']) delete process.env[k]
    const result = await tts.synthesize('**GPU** pronta. ✅', 0, tts.voiceDefaults(), {
      paola: (s, r) => piper.piperSpeech(s, r),
      windows: (s, r) => sapi.speak(s, r),
      notify: (s) => notices.push(s)
    })
    assert.equal(result.provider, 'windows')
    assert.equal(result.fallbackFrom, 'paola')
    const wav = Buffer.from(result.audioBase64, 'base64')
    assert.equal(wav.toString('ascii', 0, 4), 'RIFF')
    assert.ok(wav.length > 1000)
    fs.writeFileSync('qa/sapi-fallback.wav', wav)
    records.push({
      fallback: 'Piper assente → SAPI reale',
      bytes: wav.length,
      notices
    })
    // A real failed child process, not an injected rejection.
    fs.writeFileSync(path.join(missing, 'piper.exe'), 'invalid executable')
    fs.writeFileSync(path.join(missing, 'it_IT-paola-medium.onnx'), 'fixture')
    fs.writeFileSync(
      path.join(missing, 'it_IT-paola-medium.onnx.json'),
      JSON.stringify({ phoneme_id_map: { a: [1] } })
    )
    const failed = await tts.synthesize('Ripiego dopo errore del processo.', 0, tts.voiceDefaults(), {
      paola: (s, r) => piper.piperSpeech(s, r),
      windows: (s, r) => sapi.speak(s, r)
    })
    assert.equal(failed.provider, 'windows')
    assert.equal(Buffer.from(failed.audioBase64, 'base64').toString('ascii', 0, 4), 'RIFF')
    records.push({ fallback: 'Piper processo guasto → SAPI reale' })
  } finally {
    for (const [k, v] of Object.entries(original))
      if (v === undefined) delete process.env[k]
      else process.env[k] = v
    fs.rmSync(missing, { recursive: true, force: true })
  }
  fs.writeFileSync(
    'qa/conversation-live.json',
    JSON.stringify({ at: new Date().toISOString(), records }, null, 2)
  )
  console.log(JSON.stringify(records, null, 2))
  console.log(
    'ALL PASSED · Piper nativo, due voci, velocità/tono, fallback SAPI reale. Ascolto percettivo non eseguito.'
  )
}
main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
