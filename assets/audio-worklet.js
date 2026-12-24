// IRIS 1.2.3 PCMProcessor. Batch the worklet blocks before passing them to React.
class PCMProcessor extends AudioWorkletProcessor {
  constructor() {
    super()
    this.buf = new Float32Array(2048)
    this.at = 0
  }
  process(inputs) {
    const channel = inputs[0]?.[0]
    if (channel)
      for (const value of channel) {
        this.buf[this.at++] = value
        if (this.at === this.buf.length) {
          this.port.postMessage(this.buf, [this.buf.buffer])
          this.buf = new Float32Array(2048)
          this.at = 0
        }
      }
    return true
  }
}
registerProcessor('pcm-processor', PCMProcessor)
