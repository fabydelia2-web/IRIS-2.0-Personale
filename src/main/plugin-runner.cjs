// Isolated plugin runner. Executed as a separate Node/Electron-as-Node process.
// Protocol: one JSON request line on stdin -> one JSON response line on stdout.
'use strict'
const path = require('node:path')
let input = ''
process.stdin.setEncoding('utf8')
process.stdin.on('data', (c) => {
  input += c
  if (input.length > 1024 * 1024) {
    process.stdout.write(JSON.stringify({ ok: false, error: 'Richiesta troppo grande.' }) + '\n')
    process.exit(0)
  }
})
process.stdin.on('end', async () => {
  let response
  try {
    const req = JSON.parse(input.trim() || '{}')
    const mainFile = path.resolve(String(process.argv[2] || ''))
    const mod = require(mainFile)
    const fn = typeof mod === 'function' ? mod : mod?.call
    if (typeof fn !== 'function') throw Error('Il plugin deve esportare una funzione call(tool, args, ctx).')
    const ctx = {
      granted: Array.isArray(req.granted) ? req.granted : [],
      pluginId: req.pluginId,
      workspace: req.workspace
    }
    const result = await Promise.resolve(fn.call(mod, String(req.tool || ''), req.args || {}, ctx))
    response = { ok: true, result: result === undefined ? null : result }
  } catch (e) {
    response = { ok: false, error: String(e?.message || e).slice(0, 500) }
  }
  process.stdout.write(JSON.stringify(response) + '\n')
  process.exit(0)
})
