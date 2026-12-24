// Short wake grammars share the two acoustic models already in memory.
// Treat similar phrases as alternatives instead of activating on "Iris" alone.
class WakeDetector {
  constructor(vosk, english, italian) {
    const build = (model, phrase, alternatives) => {
      const rec = new vosk.Recognizer({
        model,
        sampleRate: 16000,
        grammar: [phrase, ...alternatives, '[unk]']
      })
      rec.setWords(true)
      return { rec, phrase, stable: 0 }
    }
    this.channels = [
      ...(english ? [build(english, 'hey iris', ['hey', 'iris', 'hey irish', 'hi iris'])] : []),
      build(italian, 'ehi iris', [
        'ehi',
        'iris',
        'ciao iris',
        'ehi siri',
        'ieri si',
        'ehi chi sei',
        'ehi come stai',
        'ehi grazie',
        'ehi apri'
      ])
    ]
  }
  reset() {
    for (const x of this.channels) {
      x.rec.reset()
      x.stable = 0
    }
  }
  accept(buf) {
    for (const x of this.channels) {
      if (x.rec.acceptWaveform(buf)) {
        const r = x.rec.result()
        x.stable = 0
        if (
          r.text === x.phrase &&
          r.result?.length === 2 &&
          r.result.every((w) => w.conf >= 0.78) &&
          r.result[1].end - r.result[0].start < 2.1
        )
          return true
      } else {
        const phrase = x.rec.partialResult().partial
        x.stable = phrase === x.phrase ? x.stable + buf.length / 2 : 0
        if (x.stable >= 8192) return true
      }
    }
    return false
  }
  free() {
    for (const x of this.channels) x.rec.free()
  }
}
module.exports = { WakeDetector }
