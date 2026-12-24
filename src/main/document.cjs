// Extract only the selected document's text. No external links, macros or embedded files.
const { workerData, parentPort } = require('node:worker_threads')
const { SaxesParser } = require('saxes')
const zip = require('yauzl')
const MAX = 14000
async function pdf(bytes) {
  const { getDocumentProxy } = await import('unpdf')
  const doc = await getDocumentProxy(bytes, {
    disableFontFace: true,
    useSystemFonts: false,
    isEvalSupported: false,
    useWorkerFetch: false,
    verbosity: 0
  })
  let text = '',
    pages = 0
  try {
    for (let i = 1; i <= Math.min(doc.numPages, 45) && text.length <= MAX; i++) {
      const page = await doc.getPage(i)
      const { items } = await page.getTextContent()
      let part = ''
      for (const item of items) {
        if (item.str != null) part += item.str + (item.hasEOL ? '\n' : ' ')
        if (part.length > MAX) break
      }
      if (part.trim()) text += '[Pagina ' + i + ']\n' + part.trim() + '\n\n'
      page.cleanup()
      pages = i
    }
    if (!text.trim())
      throw Error('Nessun testo leggibile nel PDF. Per una scansione allega la pagina come immagine.')
    return {
      content: text.trim().slice(0, MAX),
      truncated: text.trim().length > MAX || pages < doc.numPages,
      pages,
      total: doc.numPages
    }
  } finally {
    await doc.cleanup?.()
  }
}
function readXML(bytes) {
  return new Promise((ok, fail) => {
    const limit = 8 * 1024 * 1024
    zip.fromBuffer(Buffer.from(bytes), { lazyEntries: true, validateEntrySizes: true }, (error, folder) => {
      if (error) return fail(error)
      function stop(err) {
        folder.close()
        fail(err)
      }
      folder.on('error', stop)
      folder.on('end', () => stop(Error('Manca il corpo del documento.')))
      folder.on('entry', (file) => {
        if (file.fileName !== 'word/document.xml') {
          folder.readEntry()
          return
        }
        if (file.uncompressedSize > limit || file.isEncrypted())
          return stop(Error('Documento protetto o troppo grande.'))
        folder.openReadStream(file, (err, stream) => {
          if (err) return stop(err)
          const chunks = []
          let size = 0
          stream.on('data', (x) => {
            if ((size += x.length) > limit) {
              stream.destroy()
              stop(Error('Documento troppo grande.'))
              return
            }
            chunks.push(x)
          })
          stream.on('error', stop)
          stream.on('end', () => {
            folder.close()
            ok(Buffer.concat(chunks).toString('utf8'))
          })
        })
      })
      folder.readEntry()
    })
  })
}
async function docx(bytes) {
  const xml = await readXML(bytes)
  const parser = new SaxesParser({ xmlns: true })
  let part = false,
    content = ''
  parser.on('doctype', () => {
    throw Error('Documento non supportato.')
  })
  parser.on('opentag', (t) => {
    if (t.local === 't') part = true
    if (t.local === 'tab') content += '\t'
    if (t.local === 'br') content += '\n'
  })
  parser.on('text', (txt) => {
    if (part) content += txt
  })
  parser.on('closetag', (t) => {
    if (t.local === 't') part = false
    if (t.local === 'p') content += '\n'
  })
  parser.write(xml).close()
  const text = content.trim()
  if (!text) throw Error('Nessun testo leggibile nel documento Word.')
  return { content: text.slice(0, MAX), truncated: text.length > MAX }
}
async function run() {
  const { type, data } = workerData
  if (!(data instanceof Uint8Array) || data.length > 18e6) throw Error('Dimensione non supportata.')
  return type === 'pdf' ? pdf(data) : docx(data)
}
run()
  .then((result) => parentPort.postMessage(result))
  .catch((e) => {
    const reason =
      e.name === 'PasswordException'
        ? 'Il PDF richiede una password.'
        : /^Nessun testo|^Documento /.test(e.message)
          ? e.message
          : 'Impossibile estrarre il testo. Verifica che il documento sia valido e non protetto.'
    parentPort.postMessage({ error: reason })
  })
