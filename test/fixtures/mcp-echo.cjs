// Fixture MCP server for tests: newline-delimited JSON-RPC 2.0 over stdio.
'use strict'
let buffer = ''
process.stdin.setEncoding('utf8')
process.stdin.on('data', (chunk) => {
  buffer += chunk
  let idx
  while ((idx = buffer.indexOf('\n')) >= 0) {
    const line = buffer.slice(0, idx).trim()
    buffer = buffer.slice(idx + 1)
    if (!line) continue
    let msg
    try {
      msg = JSON.parse(line)
    } catch {
      continue
    }
    if (msg.id === undefined) continue // notification
    const reply = (result) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result }) + '\n')
    const error = (code, message) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, error: { code, message } }) + '\n')
    if (msg.method === 'initialize') reply({ protocolVersion: '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'echo-fixture', version: '1.0.0' } })
    else if (msg.method === 'tools/list')
      reply({
        tools: [
          {
            name: 'echo',
            description: 'Ripete il testo',
            inputSchema: { type: 'object', properties: { text: { type: 'string', description: 'Testo da ripetere' } }, required: ['text'] }
          }
        ]
      })
    else if (msg.method === 'tools/call') {
      const args = msg.params?.arguments || {}
      if (msg.params?.name !== 'echo') error(-32602, 'Strumento sconosciuto')
      else reply({ content: [{ type: 'text', text: 'ECO:' + String(args.text ?? '') }] })
    } else error(-32601, 'Metodo non trovato')
  }
})
