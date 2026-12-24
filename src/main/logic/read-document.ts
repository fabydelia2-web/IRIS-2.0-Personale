import { Worker } from 'node:worker_threads'
import path from 'node:path'
export function documentText(type: string, data: Uint8Array): Promise<any> {
  return new Promise((ok, fail) => {
    const parser = new Worker(path.join(__dirname, 'document.cjs'), {
      workerData: { type, data },
      resourceLimits: { maxOldGenerationSizeMb: 256 }
    })
    const timer = setTimeout(
      () => end({ error: 'Lettura troppo lunga. Prova con un documento più breve.' }),
      18000
    )
    let done = false
    function end(msg) {
      if (done) return
      done = true
      clearTimeout(timer)
      parser.terminate().catch(() => {})
      if (msg.error) fail(Error(msg.error))
      else ok(msg)
    }
    parser.once('message', end)
    parser.once('error', () => end({ error: 'Problema nel lettore del documento.' }))
    parser.once('exit', () => end({ error: 'Lettore documenti interrotto.' }))
  })
}
