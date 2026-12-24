import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { desktopAlias } from './permissions'
import type { ToolRegistry } from './tools'

type Fact = { id: string; text: string; uses: number; last: number; kind: string; localOnly?: boolean }
type MemoryBridge = {
  add: (text: string) => any
  list: (query?: string) => any[]
  delete: (id: string, text?: string) => boolean | Promise<boolean>
}

const normPath = (value: string) =>
  path.win32.normalize(String(value || '')).replace(/\\+$/, '').toLowerCase()
const normText = (value: string) =>
  String(value || '')
    .trim()
    .toLocaleLowerCase('it')
    .replace(/\s+/g, ' ')

export class LivingMemory {
  private facts: Fact[] = []
  private damaged = false
  private lastPaths: string[] = []
  private proposedPaths: string[] = []
  private stateFile: string
  constructor(private file: string) {
    this.stateFile = file + '.paths.json'
    this.loadPaths()
    if (!fs.existsSync(file)) return
    try {
      const rows = JSON.parse(fs.readFileSync(file, 'utf8'))
      if (!Array.isArray(rows) || rows.some((r) => !r?.id || typeof r.text !== 'string')) throw Error()
      this.facts = rows
    } catch {
      this.damaged = true
    }
  }
  private loadPaths() {
    try {
      const raw = JSON.parse(fs.readFileSync(this.stateFile, 'utf8'))
      if (Array.isArray(raw?.lastResolvedPaths))
        this.lastPaths = raw.lastResolvedPaths.filter((x: any) => typeof x === 'string').slice(0, 60)
      if (Array.isArray(raw?.proposedPaths))
        this.proposedPaths = raw.proposedPaths.filter((x: any) => typeof x === 'string').slice(-80)
    } catch {}
  }
  private savePathsState() {
    try {
      fs.mkdirSync(path.dirname(this.stateFile), { recursive: true })
      fs.writeFileSync(
        this.stateFile + '.tmp',
        JSON.stringify({ lastResolvedPaths: this.lastPaths, proposedPaths: this.proposedPaths }),
        'utf8'
      )
      fs.renameSync(this.stateFile + '.tmp', this.stateFile)
    } catch {}
  }
  get lastResolvedPaths() {
    return [...this.lastPaths]
  }
  private setLastResolvedPaths(paths: string[]) {
    const unique = [
      ...new Set(
        paths
          .filter((x) => typeof x === 'string' && /^(?:[a-z]:\\|\\\\)/i.test(x))
          .map((x) => path.win32.normalize(x).replace(/\\+$/, ''))
      )
    ].slice(0, 40)
    const changed =
      unique.length !== this.lastPaths.length ||
      unique.some((item, index) => normPath(item) !== normPath(this.lastPaths[index] || ''))
    this.lastPaths = unique
    if (changed) this.proposedPaths = []
    this.savePathsState()
  }
  private captureProposed(answer: string) {
    const text = String(answer || '')
    const lower = text.toLowerCase()
    const candidates = this.lastPaths.filter((item) => lower.includes(item.toLowerCase()))
    for (const match of text.match(/[a-z]:\\[^\r\n"'<>|?*]+/gi) || []) {
      for (const piece of match.split(/\s+(?=[a-z]:\\)|[,;]\s*(?=[a-z]:\\)/i)) {
        const trimmed = piece.trim()
        const known = this.lastPaths.find((item) => {
          const base = item.toLowerCase()
          const value = trimmed.toLowerCase()
          return value === base || value.startsWith(base + ' ') || value.startsWith(base + ',')
        })
        const cleaned =
          known ||
          trimmed
            .replace(/\s+(?:e|oppure|o|and|or)\s+[^\\/]*$/i, '')
            .trim()
            .replace(/[.,;:)\]}]+$/, '')
        if (cleaned.length > 2) candidates.push(cleaned)
      }
    }
    if (!candidates.length) return
    const seen = new Set(this.proposedPaths.map(normPath))
    for (const item of candidates) {
      const key = normPath(item)
      if (seen.has(key)) continue
      seen.add(key)
      this.proposedPaths.push(item)
    }
    this.proposedPaths = this.proposedPaths.slice(-80)
    this.savePathsState()
  }
  private desktopRoots() {
    const roots = new Set<string>()
    try {
      roots.add(normPath(desktopAlias('Desktop')))
    } catch {}
    roots.add(normPath(path.join(os.homedir(), 'Desktop')))
    roots.add(normPath('C:\\Users\\Public\\Desktop'))
    return [...roots].filter(Boolean)
  }
  /** Percorsi dell'ultima ricerca, filtrati per richieste «un altro» e «non sul desktop». */
  pathsForRequest(text = '') {
    let paths = this.lastPaths.slice()
    const desktop = this.desktopRoots()
    const onDesktop = (item: string) => {
      const n = normPath(item)
      return desktop.some((root) => n === root || n.startsWith(root + '\\'))
    }
    const notDesktop = /\b(?:non\s+(?:sia\s+)?(?:sul|nel)\s+desktop|fuori\s+dal\s+desktop|divers[oa]\s+dal\s+desktop)\b/i.test(text)
    const another = /\b(?:un\s+altro|un['’]altra|altro\s+risultato|altro\s+file|altra\s+cartella|non\s+quello)\b/i.test(text)
    const desktopAsked = /\b(?:sul|nel)\s+desktop\b/i.test(text) && !notDesktop
    if (notDesktop || (another && !desktopAsked)) paths = paths.filter((item) => !onDesktop(item))
    if (another) {
      const proposed = new Set(this.proposedPaths.map(normPath))
      const filtered = paths.filter((item) => !proposed.has(normPath(item)))
      if (filtered.length === paths.length && paths.length > 1) return filtered.slice(1)
      paths = filtered
    }
    return paths
  }
  private save(rows: Fact[]) {
    if (this.damaged) throw Error('Memoria illeggibile. Originale conservato.')
    fs.mkdirSync(path.dirname(this.file), { recursive: true })
    fs.writeFileSync(this.file + '.tmp', JSON.stringify(rows), 'utf8')
    fs.renameSync(this.file + '.tmp', this.file)
    this.facts = rows
  }
  exchange(source: 'PC' | 'HUD' | 'TG', question: string, answer: string, localOnly = false) {
    const compact = (value: string) => value.replace(/\s+/g, ' ').trim().slice(0, 220)
    if (!question.trim() || !answer.trim() ||
        /password|segreto|token\b|credenzial|chiave api|\bpin\b|(?:sk-|AIza)[\w-]{16,}/i.test(question + '\n' + answer)) return
    const text = '[' + source + '] ' + compact(question) + ' → ' + compact(answer)
    const turns = this.facts.filter(r => r.kind === 'scambio')
    const row = { id: randomUUID(), text, kind: 'scambio', uses: 1, last: Date.now(), localOnly }
    this.save([...this.facts.filter(r => r.kind !== 'scambio'), ...turns.slice(-11), row])
    this.captureProposed(answer)
  }
  thread(cloud = false) {
    return this.facts.filter(r => r.kind === 'scambio' && !(cloud && r.localOnly)).slice(-12).map(r => r.text)
  }
  clearThread() {
    this.save(this.facts.filter(r => r.kind !== 'scambio'))
  }
  forget(id: string) {
    const key = String(id || '').trim()
    if (!key) return false
    const lower = key.toLocaleLowerCase('it')
    const match = this.facts.find(
      (r) => r.id === key || r.text.trim().toLocaleLowerCase('it') === lower
    )
    if (!match) return false
    this.save(this.facts.filter((r) => r !== match))
    return true
  }
  remember(text: string, kind = 'preferenza') {
    text = text.trim().slice(0, 400)
    if (!text) throw Error('Ricordo vuoto')
    const old = this.facts.find((r) => r.text === text && r.kind === kind)
    const row = { id: old?.id || randomUUID(), text, kind, uses: (old?.uses || 0) + 1, last: Date.now() }
    const rest = this.facts.filter((r) => r !== old)
    this.save([
      row,
      ...rest.filter((r) => r.kind === kind).slice(0, 99),
      ...rest.filter((r) => r.kind !== kind)
    ])
    return row
  }
  learnPreference(message: string) {
    const match =
      /^(?:io\s+)?(preferisco|uso di solito|il mio monitor principale è)\s+([^?!\n]{2,180})[.!]?$/iu.exec(
        message.trim()
      )
    if (match && !/password|segreto|token|credenzial|chiave|codice|pin\b/i.test(message))
      this.remember(match[0])
  }
  observe(tool: string, args: any, result: any) {
    if (tool === 'memory_manage' || result?.verified === false || result?.error) return
    if (tool === 'pc_search' && Array.isArray(result?.results)) {
      const paths = result.results.filter((x: any) => typeof x === 'string')
      this.setLastResolvedPaths(paths)
    } else if (tool === 'pc_list' && typeof result?.path === 'string') {
      const entries = Array.isArray(result.entries)
        ? result.entries
            .map((entry: any) =>
              entry && typeof entry.name === 'string' ? path.win32.join(result.path, entry.name) : ''
            )
            .filter(Boolean)
        : []
      this.setLastResolvedPaths([result.path, ...entries])
    }
    const file = result?.path || args.path
    if (tool.startsWith('pc_') && typeof file === 'string') {
      const folder = ['pc_list', 'pc_mkdir', 'pc_search'].includes(tool) ? file : path.win32.dirname(file)
      this.remember(folder, 'cartella')
    }
    if (tool === 'os_window_control' && args.monitor && result?.verified)
      this.remember((args.process || 'Finestra') + ' su monitor ' + args.monitor, 'monitor')
    if (result?.verified || ['pc_read', 'pc_list', 'pc_search', 'pc_open_path', 'pc_open_app'].includes(tool))
      this.remember(
        [
          tool,
          args.action,
          tool === 'pc_open_app' ? args.id : tool === 'pc_open_path' ? args.path : undefined
        ]
          .filter(Boolean)
          .join(' '),
        'azione'
      )
  }
  relevant(query: string, limit = 6) {
    const words = (query.toLowerCase().match(/[\p{L}\d]{3,}/gu) || [])
      .filter(w => !/^(?:per|con|del|della|che|una|mio|mia|come|cosa|sono|non|quale)$/.test(w))
    return this.recall(query, 400).filter(row =>
      words.some(w => row.text.toLowerCase().includes(w))).slice(0, limit)
  }
  recall(query = '', limit = 6) {
    const words = query.toLowerCase().match(/[\p{L}\d]{3,}/gu) || []
    const score = (r: Fact) =>
      words.filter((w) => r.text.toLowerCase().includes(w)).length * 20 +
      Math.min(8, r.uses) +
      (r.kind === 'preferenza' ? 2 : 0)
    const sorted = this.facts.filter(r => r.kind !== 'scambio').sort((a, b) => score(b) - score(a) || b.last - a.last)
    const recent = this.facts.filter((r) => r.kind === 'azione').slice(0, 2)
    return [...new Set([...sorted.slice(0, Math.max(0, limit - 2)), ...recent, ...sorted])].slice(0, limit)
  }
  register(registry: ToolRegistry, bridge?: MemoryBridge) {
    registry.register({
      name: 'memory_manage',
      category: 'system',
      agent: 'PC Agent',
      description:
        'Consulta, salva o elimina per id ricordi e preferenze locali. Salva solo fatti personali espliciti e pertinenti.',
      params: {
        action: {
          type: 'string',
          required: true,
          enum: ['list', 'add', 'delete'],
          description: 'Operazione'
        },
        text: { type: 'string', description: 'Fatto o ricerca', maxLength: 400 },
        id: { type: 'string', description: 'ID da eliminare' }
      },
      run: async (a) => {
        if (a.action === 'list') {
          const facts = this.recall(a.text, 400)
          const seen = new Set(facts.map((r) => normText(r.text)))
          const memories = bridge
            ? (await bridge.list(a.text)).filter(
                (m) => m && typeof m.fact === 'string' && !seen.has(normText(m.fact))
              )
            : []
          return { facts, ...(bridge ? { memories } : {}), verified: !this.damaged }
        }
        if (a.action === 'add') {
          const memory = bridge ? await bridge.add(a.text || '') : undefined
          if (memory !== undefined && memory !== null && memory !== false) {
            const source = typeof memory === 'object' && 'fact' in memory ? memory : { fact: a.text || '' }
            return {
              fact: {
                id: source.id || randomUUID(),
                text: String(source.fact || a.text || ''),
                kind: source.kind || 'preferenza',
                uses: 1,
                last: Date.now()
              },
              memory,
              verified: true
            }
          }
          return { fact: this.remember(a.text || ''), verified: true }
        }
        const stored = this.facts.find((r) => r.id === a.id)
        if (stored) {
          if (bridge) await bridge.delete(a.id, stored.text)
          this.save(this.facts.filter((r) => r.id !== a.id))
          return { deleted: a.id, verified: true }
        }
        if (bridge && (await bridge.delete(a.id))) return { deleted: a.id, verified: true }
        throw Error('Ricordo assente')
      }
    })
  }
}
