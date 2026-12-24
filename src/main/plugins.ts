// Plugin system: declarative manifest, capability permissions, isolated execution in a child process.
// Plugins live in a local folder only; no remote installation is performed by IRIS.
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { spawn } from 'node:child_process'
import type { ToolRegistry, ToolDef, ToolParam } from './tools'

export const PLUGIN_PERMISSIONS = ['filesystem:read', 'filesystem:write', 'network', 'process', 'clipboard'] as const
export type PluginPermission = (typeof PLUGIN_PERMISSIONS)[number]

export interface PluginTool {
  name: string
  description: string
  params: Record<string, ToolParam>
}

export interface PluginManifest {
  id: string
  name: string
  version: string
  description: string
  permissions: PluginPermission[]
  tools: PluginTool[]
  /** local main file relative to plugin folder, default main.cjs */
  main: string
  folder: string
}

export interface PluginSummary extends Omit<PluginManifest, 'folder'> {
  enabled: boolean
  valid: boolean
  error?: string
}

export interface PluginManagerOptions {
  dir: string
  runnerPath: string
  /** shared tool registry populated with enabled plugin tools */
  registry?: ToolRegistry
  /** executable used to run the isolated process (node or Electron with ELECTRON_RUN_AS_NODE=1) */
  execPath: string
  env?: NodeJS.ProcessEnv
  workspace?: string
  timeoutMs?: number
  enabled?: string[]
  persist?: (enabled: string[]) => void
  call?: (req: any, opts: any) => Promise<any>
}

const ID = /^[a-z0-9][a-z0-9_-]{1,31}$/i
const TOOL = /^[a-z][a-z0-9_]{1,40}$/i
const VERSION = /^\d+\.\d+\.\d+(?:-[0-9a-z.-]+)?$/i

function parseManifest(raw: any, expectedId: string, folder: string): PluginManifest {
  if (!raw || typeof raw !== 'object') throw Error('Manifest non valido.')
  if (Array.isArray(raw) || Object.getPrototypeOf(raw) !== Object.prototype) throw Error('Manifest non valido.')
  if (raw.apiVersion !== undefined && raw.apiVersion !== 1) throw Error('Versione API plugin non supportata.')
  const id = String(raw.id || '')
  if (!ID.test(id) || id !== expectedId) throw Error('ID plugin non valido o non corrispondente alla cartella.')
  const version = String(raw.version || '')
  if (!VERSION.test(version)) throw Error('Versione plugin non valida (usa x.y.z).')
  const mainRel = String(raw.main || 'main.cjs').replace(/\\/g, '/')
  if (mainRel.includes('..') || path.isAbsolute(mainRel) || mainRel.includes(':') || mainRel.includes('\0')) throw Error('Percorso main del plugin non valido.')
  const perms = Array.isArray(raw.permissions) ? raw.permissions : []
  if (perms.some((p: any) => !PLUGIN_PERMISSIONS.includes(p))) throw Error('Permesso plugin non riconosciuto.')
  if (!Array.isArray(raw.tools) || raw.tools.length < 1 || raw.tools.length > 30) throw Error('Il plugin deve dichiarare da 1 a 30 strumenti.')
  const tools: PluginTool[] = raw.tools.map((t: any) => {
    if (!t || !TOOL.test(String(t.name || ''))) throw Error('Nome strumento plugin non valido.')
    if (t.permissions !== undefined && (!Array.isArray(t.permissions) || t.permissions.some((p: any) => !perms.includes(p)))) throw Error('Permessi strumento non dichiarati dal plugin.')
    const params: Record<string, ToolParam> = {}
    for (const [k, v] of Object.entries(t.params || {})) {
      const p: any = v
      if (!/^[a-z][a-z0-9_]{0,30}$/i.test(k)) throw Error('Parametro plugin non valido: ' + k)
      if (!p || !['string', 'number', 'boolean', 'object'].includes(p.type)) throw Error('Tipo parametro plugin non valido.')
      const type = p.type
      params[k] = { type, description: String(p?.description || '').slice(0, 200), required: !!p?.required }
    }
    return { name: String(t.name), description: String(t.description || '').slice(0, 300), params }
  })
  return {
    id,
    name: String(raw.name || id).slice(0, 80),
    version,
    description: String(raw.description || '').slice(0, 400),
    permissions: [...new Set(perms)] as PluginPermission[],
    tools,
    main: mainRel,
    folder
  }
}

/** Run one plugin tool in an isolated process. */
export function callIsolatedPlugin(req: any, opts: { execPath: string; runnerPath: string; env?: NodeJS.ProcessEnv; timeoutMs?: number; signal?:AbortSignal }): Promise<any> {
  return new Promise((resolve, reject) => {
    const timeout = opts.timeoutMs || 15000
    const childEnv: NodeJS.ProcessEnv = {}
    for (const key of ['PATH', 'Path', 'SystemRoot', 'WINDIR', 'TEMP', 'TMP', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA']) if (process.env[key]) childEnv[key] = process.env[key]
    const flags=['--permission','--allow-fs-read='+opts.runnerPath, '--allow-fs-read='+path.dirname(req.mainPath)]
    if (req.granted.includes('filesystem:read')) flags.push('--allow-fs-read='+req.workspace)
    if (req.granted.includes('filesystem:write')) flags.push('--allow-fs-write='+path.join(req.workspace,'PluginData',req.pluginId))
    if (req.granted.includes('process')) flags.push('--allow-child-process')
    if (req.granted.includes('network') && process.allowedNodeEnvironmentFlags.has('--allow-net')) flags.push('--allow-net')
    const child = spawn(opts.execPath, [...flags,opts.runnerPath, req.mainPath], {
      signal:opts.signal,
      env: { ...childEnv, ...(opts.env || {}), ELECTRON_RUN_AS_NODE: '1' },
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe']
    })
    let out = '',
      err = ''
    const timer = setTimeout(() => {
      child.kill()
      reject(Error('Plugin non ha risposto in tempo.'))
    }, timeout)
    child.stdin.on('error',reject)
    child.stdout.on('data', (x) => {
      out += x.toString('utf8')
      if (Buffer.byteLength(out)>1024*1024) {child.kill();reject(Error('Risposta plugin troppo grande.'))}
    })
    child.stderr.on('data', (x) => {
      if (err.length < 4000) err += x.toString('utf8')
    })
    child.once('error', (e) => {
      clearTimeout(timer)
      reject(Error('Avvio plugin non riuscito: ' + e.message))
    })
    child.once('close', () => {
      clearTimeout(timer)
      try {
        const line = out.trim().split(/\r?\n/).filter(Boolean).pop() || ''
        const res = JSON.parse(line)
        if (!res.ok) reject(Error(res.error || 'Errore plugin.'))
        else resolve(res.result)
      } catch {
        reject(Error('Risposta plugin non valida. ' + (err.trim().slice(0, 160) || '')))
      }
    })
    child.stdin.end(JSON.stringify(req))
  })
}

export class PluginManager {
  private plugins = new Map<string, PluginManifest>()
  private enabled = new Set<string>()
  private errors = new Map<string, string>()

  constructor(private opts: PluginManagerOptions) {
    for (const id of opts.enabled || []) if (ID.test(id)) this.enabled.add(id)
  }

  async refresh() {
    this.plugins.clear()
    this.errors.clear()
    fs.mkdirSync(this.opts.dir, { recursive: true })
    let dirs: fs.Dirent[] = []
    try {
      dirs = await fsp.readdir(this.opts.dir, { withFileTypes: true })
    } catch {}
    for (const d of dirs) {
      if (!d.isDirectory() || !ID.test(d.name)) continue
      const folder = path.join(this.opts.dir, d.name)
      try {
        const realFolder = await fsp.realpath(folder)
        const realRoot = await fsp.realpath(this.opts.dir)
        if (path.dirname(realFolder) !== realRoot) throw Error('Cartella plugin fuori dalla directory autorizzata.')
        const raw = JSON.parse(await fsp.readFile(path.join(folder, 'plugin.json'), 'utf8'))
        const manifest = parseManifest(raw, d.name, folder)
        const main = await fsp.realpath(path.join(folder, manifest.main))
        if (!main.startsWith(realFolder + path.sep) || !fs.statSync(main).isFile()) throw Error('File principale del plugin fuori dalla cartella o mancante.')
        this.plugins.set(d.name, manifest)
      } catch (e: any) {
        this.errors.set(d.name, String(e?.message || e).slice(0, 200))
      }
    }
    this.syncRegistry()
    return this.list()
  }

  list(): PluginSummary[] {
    const out: PluginSummary[] = []
    for (const p of this.plugins.values()) {
      const { folder, ...rest } = p
      out.push({ ...rest, enabled: this.enabled.has(p.id), valid: true })
    }
    for (const [id, error] of this.errors) {
      out.push({ id, name: id, version: '', description: '', permissions: [], tools: [], main: '', enabled: false, valid: false, error })
    }
    return out
  }

  private syncRegistry() {
    const reg = this.opts.registry
    if (!reg) return
    for(const entry of reg.list()) if(entry.source==='plugin')reg.unregister(entry.name,'plugin')
    for (const p of this.plugins.values()) {
      for (const t of p.tools) {
        const name = 'plugin.' + p.id + '.' + t.name
        reg.unregister(name, 'plugin')
        if (!this.enabled.has(p.id)) continue
        const def: ToolDef = {
          name,
          description: '[' + p.name + ' ' + p.version + '] ' + t.description,
          category: 'plugin',
          agent: 'Plugin Agent',
          params: t.params,
          run: (args,ctx) =>
            this.callTool(p, t.name, args,ctx.signal)
        }
        try {
          reg.register(def, 'plugin')
        } catch {}
      }
    }
  }

  /** Enable or disable a plugin. Enabling is a user decision; the caller should require explicit confirmation. */
  setEnabled(id: string, on: boolean) {
    if (!this.plugins.has(id)) throw Error('Plugin non trovato: ' + id)
    if (on) this.enabled.add(id)
    else this.enabled.delete(id)
    if (!on) {
      const reg = this.opts.registry
      const p = this.plugins.get(id)!
      if (reg) for (const t of p.tools) reg.unregister('plugin.' + id + '.' + t.name, 'plugin')
    }
    this.syncRegistry()
    this.persist()
    return this.list()
  }

  private persist() {
    try {
      this.opts.persist?.([...this.enabled])
    } catch {}
  }

  async callTool(pluginOrId: PluginManifest | string, tool: string, args: any, signal?:AbortSignal) {
    const p = typeof pluginOrId === 'string' ? this.plugins.get(pluginOrId) : pluginOrId
    if (!p) throw Error('Plugin non trovato.')
    if (!this.enabled.has(p.id)) throw Error('Plugin disattivato: ' + p.name + '.')
    if (!p.tools.some((t) => t.name === tool)) throw Error('Strumento non dichiarato dal plugin: ' + tool)
    const actual=await fsp.realpath(path.join(p.folder,p.main))
    if(!actual.startsWith(await fsp.realpath(p.folder)+path.sep))throw Error('Percorso plugin modificato.')
    const req = {
      pluginId: p.id,
      tool,
      args: args || {},
      granted: p.permissions,
      workspace: this.opts.workspace || 'C:\\IRIS',
      mainPath: path.join(p.folder, p.main)
    }
    if (this.opts.call) return this.opts.call(req, this.opts)
    const result = await callIsolatedPlugin(req, {
      execPath: this.opts.execPath,
      runnerPath: this.opts.runnerPath,
      env: { ...(this.opts.env || {}), IRIS_PLUGIN_PERMISSIONS: p.permissions.join(','), IRIS_PLUGIN_DIR: p.folder },
      signal, timeoutMs: this.opts.timeoutMs
    })
    if (Buffer.byteLength(JSON.stringify(result ?? null), 'utf8') > 1024 * 1024) throw Error('Risposta plugin troppo grande.')
    return result
  }
}
