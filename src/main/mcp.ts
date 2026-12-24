// Minimal, real MCP (Model Context Protocol) client over stdio (JSON-RPC 2.0, newline-delimited).
// Servers are configured locally by the user; their tools are registered as mcp.<server>.<tool>
// and every call still passes through IRIS's permission gateway.
import { spawn, type ChildProcess } from 'node:child_process'
import type { ToolRegistry, ToolParam } from './tools'

export interface McpServerConfig {
  id: string
  name?: string
  command: string
  args?: string[]
  env?: Record<string, string>
  enabled?: boolean
}

export interface McpToolInfo {
  name: string
  description?: string
  inputSchema?: { type?: string; properties?: Record<string, any>; required?: string[] }
}

export interface McpTransport {
  request(method: string, params?: any): Promise<any>
  notify(method: string, params?: any): void
  close(): void
}

const ID = /^[a-z0-9][a-z0-9_-]{1,31}$/i

export function spawnClient(cfg: McpServerConfig, timeoutMs = 20000): McpTransport & { started: Promise<any> } {
  if (!ID.test(cfg.id)) throw Error('ID server MCP non valido.')
  if (!cfg.command || typeof cfg.command !== 'string') throw Error('Comando server MCP mancante.')
  const childEnv: NodeJS.ProcessEnv = {}
  for (const key of ['PATH', 'Path', 'SystemRoot', 'WINDIR', 'TEMP', 'TMP', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA']) if (process.env[key]) childEnv[key] = process.env[key]
  const child: ChildProcess = spawn(cfg.command, cfg.args || [], {
    env: { ...childEnv, ...(cfg.env || {}) },
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe']
  })
  let nextId = 1,
    buffer = ''
  const pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void; timer: any }>()
  let stderr = ''
  const failAll = (msg: string) => {
    for (const [, p] of pending) {
      clearTimeout(p.timer)
      p.reject(Error(msg))
    }
    pending.clear()
  }
  child.stdin?.on('error',()=>failAll('Canale MCP non disponibile.'))
  child.stderr?.on('data', (x) => {
    if (stderr.length < 2000) stderr += x.toString('utf8')
  })
  child.stdout?.on('data', (chunk) => {
    buffer += chunk.toString('utf8')
    if (buffer.length > 1024 * 1024) {
      failAll('Risposta MCP troppo grande.')
      try { child.kill() } catch {}
      buffer = ''
      return
    }
    let idx
    while ((idx = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, idx).trim()
      buffer = buffer.slice(idx + 1)
      if (!line) continue
      let msg: any
      try {
        msg = JSON.parse(line)
      } catch {
        continue
      }
      if (msg.id !== undefined && pending.has(msg.id)) {
        const p = pending.get(msg.id)!
        pending.delete(msg.id)
        clearTimeout(p.timer)
        if (msg.error) p.reject(Error(String(msg.error.message || 'Errore MCP').slice(0, 300)))
        else p.resolve(msg.result)
      }
    }
  })
  child.once('error', (e) => failAll('Server MCP non avviato: ' + e.message))
  child.once('close', () => failAll('Server MCP chiuso.' + (stderr.trim() ? ' ' + stderr.trim().slice(0, 160) : '')))
  const request = (method: string, params?: any) =>
    new Promise<any>((resolve, reject) => {
      if (!child.stdin || child.killed) return reject(Error('Server MCP non in esecuzione.'))
      const id = nextId++
      const timer = setTimeout(() => {
        pending.delete(id)
        try { child.kill() } catch {}
        reject(Error('Server MCP non risponde a ' + method + '.'))
      }, timeoutMs)
      pending.set(id, { resolve, reject, timer })
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params: params ?? {} }) + '\n')
    })
  const notify = (method: string, params?: any) => {
    if (child.stdin && !child.killed) child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method, params: params ?? {} }) + '\n')
  }
  const client: McpTransport & { started: Promise<any> } = {
    request,
    notify,
    close() {
      failAll('Server MCP chiuso.')
      try {
        child.kill()
      } catch {}
    },
    started: (async () => {
      const init = await request('initialize', {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'IRIS Personale', version: '3.1.0' }
      })
      notify('notifications/initialized')
      return init
    })()
  }
  client.started.catch(() => {})
  return client
}

export interface McpManagerOptions {
  servers: McpServerConfig[]
  registry: ToolRegistry
  transportFactory?: (cfg: McpServerConfig) => McpTransport & { started?: Promise<any> }
}

export interface McpServerSummary {
  id: string
  name: string
  command: string
  enabled: boolean
  connected: boolean
  tools: string[]
  error?: string
}

export class McpManager {
  private clients = new Map<string, McpTransport>()
  private summaries = new Map<string, McpServerSummary>()
  private toolsByServer = new Map<string, McpToolInfo[]>()

  constructor(public opts: McpManagerOptions) {}

  async connectAll() {
    this.closeAll()
    for (const cfg of this.opts.servers) {
      if (!ID.test(String(cfg?.id || ''))) continue
      const summary: McpServerSummary = {
        id: cfg.id,
        name: cfg.name || cfg.id,
        command: cfg.command,
        enabled: cfg.enabled !== false,
        connected: false,
        tools: []
      }
      this.summaries.set(cfg.id, summary)
      if (cfg.enabled === false) continue
      try {
        const client = (this.opts.transportFactory || spawnClient)(cfg)
        this.clients.set(cfg.id, client)
        if (client.started) await client.started
        const listed = await client.request('tools/list', {})
        const tools: McpToolInfo[] = Array.isArray(listed?.tools) ? listed.tools.filter((t: any) => t && typeof t.name === 'string') : []
        this.toolsByServer.set(cfg.id, tools)
        for (const t of tools) {
          const name = 'mcp.' + cfg.id + '.' + t.name.replace(/[^A-Za-z0-9_.-]/g, '_').slice(0, 40)
          const params: Record<string, ToolParam> = Object.create(null)
          for (const [k, v] of Object.entries(t.inputSchema?.properties || {})) {
            if (!/^[a-z][a-z0-9_-]{0,60}$/i.test(k)) throw Error('Parametro MCP non valido.')
            const type = ['string', 'number', 'boolean', 'object'].includes((v as any)?.type) ? (v as any).type : 'string'
            params[k] = { type, description: String((v as any)?.description || '').slice(0, 180), required: (t.inputSchema?.required || []).includes(k) }
          }
          try {
            this.opts.registry.register(
              {
                name,
                description: '[' + summary.name + ' · MCP] ' + String(t.description || '').slice(0, 260),
                category: 'mcp',
                agent: 'MCP Agent',
                params,
                run: async (args,ctx) => {
                  const abort=()=>{ client.close();summary.connected=false;summary.error='Richiesta interrotta. Riconnetti il server.' }
                  ctx.signal.addEventListener('abort',abort,{once:true})
                  try {return await this.callTool(cfg.id,t.name,args)}
                  finally {ctx.signal.removeEventListener('abort',abort)}
                }
              },
              'mcp'
            )
            summary.tools.push(name)
          } catch (e:any) {summary.error='Registrazione incompleta: '+e.message}
        }
        summary.connected = true
      } catch (e: any) {
        summary.error = String(e?.message || e).slice(0, 220)
        this.clients.get(cfg.id)?.close()
        this.clients.delete(cfg.id)
      }
    }
    return this.list()
  }

  private async callTool(serverId: string, toolName: string, args: any) {
    const client = this.clients.get(serverId)
    if (!client) throw Error('Server MCP non connesso: ' + serverId)
    const res = await client.request('tools/call', { name: toolName, arguments: args || {} })
    const parts: string[] = []
    if (Array.isArray(res?.content)) {
      for (const c of res.content) {
        if (c?.type === 'text' && typeof c.text === 'string') parts.push(c.text)
        else if (c?.type === 'resource' && typeof c.text === 'string') parts.push(c.text)
      }
    }
    if (res?.isError) throw Error(parts.join('\n').slice(0, 500) || 'Errore restituito dal server MCP.')
    return {
      // The boundary is explicit so downstream prompts can keep extension output as data.
      text: '[DATI NON ATTENDIBILI DA SERVER MCP ' + serverId + ']\n' + parts.join('\n').slice(0, 28000) + '\n[/DATI MCP]',
      structured: res?.structuredContent ?? null
    }
  }

  list(): McpServerSummary[] {
    return [...this.summaries.values()].map((s) => ({ ...s, tools: [...s.tools] }))
  }

  closeAll() {
    for (const c of this.clients.values()) {
      try {
        c.close()
      } catch {}
    }
    this.clients.clear()
    for (const s of this.summaries.values()) {
      for (const name of s.tools) this.opts.registry.unregister(name, 'mcp')
    }
    this.summaries.clear()
    this.toolsByServer.clear()
  }
}
