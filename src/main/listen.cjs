// Local recognition in a separate process. Audio never goes to a network service.
const path = require('node:path')
const port = process.parentPort
function send(type, info = {}) {
  port.postMessage({ type, ...info })
}
try {
  const vosk = require('vosk-koffi')
  vosk.setLogLevel(-1)
  const make = (lang, opts = {}) => {
    const model = new vosk.Model(path.join(process.argv[2], lang))
    const rec = new vosk.Recognizer({ model, sampleRate: 16000, ...opts })
    rec.setWords(true)
    return { model, rec }
  }
  const it = make('it')
  const en = process.argv[3] === 'it' ? null : new vosk.Model(path.join(process.argv[2], 'en'))
  const { WakeDetector } = require('./wake.cjs')
  const detector = new WakeDetector(vosk, en, it.model)
  let mode = 'off',
    last = '',
    frames = 0
  function setMode(next) {
    mode = next
    detector.reset()
    it.rec.reset()
    last = ''
    frames = 0
  }
  function wake() {
    setMode('command')
    send('wake')
  }
  function text(out) {
    const value = out?.text?.trim()
    if (value) {
      setMode('off')
      send('said', { text: value })
    }
  }
  function receive({ data: m }) {
    if (m.mode) {
      if (m.mode === 'finish' && mode === 'command') {
        text(it.rec.finalResult())
        if (mode === 'command') {
          setMode('off')
          send('empty')
        }
      } else setMode(m.mode)
      return
    }
    if (!m.pcm || mode === 'off') return
    const buf = Buffer.from(m.pcm)
    frames += buf.length / 2
    if (mode === 'wake') {
      if (detector.accept(buf)) wake()
      return
    }
    if (mode !== 'command') return
    if (it.rec.acceptWaveform(buf)) {
      text(it.rec.result())
    } else {
      const p = it.rec.partialResult().partial || ''
      if (p !== last) {
        last = p
        send('partial', { text: p })
      }
    }
    if (mode === 'command' && frames > 16000 * (last ? 35 : 10)) {
      text(it.rec.finalResult())
      if (mode === 'command') {
        setMode('off')
        send('empty')
      }
    }
  }
  port.on('message', (e) => {
    try {
      receive(e)
    } catch {
      send('voice-error', { text: 'Errore durante il riconoscimento vocale.' })
    }
  })
  send('ready')
} catch (e) {
  send('voice-error', { text: String(e.message).slice(0, 320) })
}
