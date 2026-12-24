const { app, utilityProcess } = require('electron')
const path = require('path'),
  fs = require('fs')
app.setPath('userData', fs.mkdtempSync(path.join(app.getPath('temp'), 'iris-audio-test-')))
const { speak } = require('../dist/speech-test.cjs')
const out = []
app.whenReady().then(() => {
  const child = utilityProcess.fork(path.resolve('dist/listen.cjs'), [path.resolve('models')])
  const timer = setTimeout(() => {
    console.error('timeout')
    child.kill()
    app.exit(1)
  }, 45000)
  const emit = (mode) => child.postMessage({ mode })
  async function play(mode, text, lang) {
    const wav = Buffer.from(await speak(text, 0, lang), 'base64')
    const ind = wav.indexOf('data') + 8
    const rate = wav.readUInt32LE(24)
    const pcm = wav.subarray(ind)
    const n = Math.floor(((pcm.length / 2) * 16000) / rate)
    const out = Buffer.alloc(10000 + 2 * n + 47000)
    for (let i = 0; i < n; i++)
      out.writeInt16LE(pcm.readInt16LE(2 * Math.floor((i * rate) / 16000)), 10000 + 2 * i)
    console.log(mode, lang, rate, text)
    emit(mode)
    for (let i = 0; i < out.length; i += 3200) {
      const data = Uint8Array.from(out.subarray(i, i + 3200))
      child.postMessage({ pcm: data.buffer })
    }
  }
  child.on('message', async (m) => {
    console.log(m)
    if (m.type === 'ready') await play('wake', 'Hey Iris', 'en-US')
    if (m.type === 'wake') {
      out.push('wake')
      await play('command', 'che ore sono', 'it-IT')
    }
    if (m.type === 'said' || m.type === 'voice-error' || m.type === 'empty') {
      clearTimeout(timer)
      child.kill()
      app.exit(m.text === 'che ore sono' && out[0] === 'wake' ? 0 : 1)
    }
  })
  child.on('exit', (c) => {
    if (c) console.log('child closed', c)
  })
})
