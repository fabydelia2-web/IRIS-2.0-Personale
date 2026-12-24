// Risoluzione generica delle applicazioni installate su Windows.
// Nessun blocco "applicazione non autorizzata": alias noti, percorsi standard,
// PATH, App Paths (HKLM/HKCU), Start Menu, Get-StartApps e scorciatoie .lnk.
import fs from 'node:fs'
import path from 'node:path'
import { execFile, spawnSync } from 'node:child_process'

export interface AppCandidate {
  kind: 'exe' | 'lnk' | 'uri' | 'uwp'
  target: string
  args: string[]
  source: string
}

export interface StartApp {
  name: string
  appId: string
}

export interface AppResolverOptions {
  env?: Record<string, string | undefined>
  platform?: string
  registryQuery?: (key: string) => string | undefined
  listStartApps?: () => Promise<StartApp[]>
}

interface AppAlias {
  label: string
  exe: string[]
  uri?: string
  names: string[]
  hints: string[]
}

export function normalizeAppKey(value: string): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
}

export const APP_ALIASES: Record<string, AppAlias> = {
  calcolatrice: { label: 'Calcolatrice', exe: ['calc.exe'], names: ['calcolatrice', 'calculator', 'calcolatrice windows'], hints: [] },
  calculator: { label: 'Calcolatrice', exe: ['calc.exe'], names: ['calcolatrice', 'calculator'], hints: [] },
  blocco: { label: 'Blocco note', exe: ['notepad.exe'], names: ['blocco note', 'blocco', 'notepad', 'blocconote'], hints: [] },
  blocconote: { label: 'Blocco note', exe: ['notepad.exe'], names: ['blocco note', 'blocco', 'notepad', 'blocconote'], hints: [] },
  notepad: { label: 'Blocco note', exe: ['notepad.exe'], names: ['blocco note', 'blocco', 'notepad'], hints: [] },
  paint: { label: 'Paint', exe: ['mspaint.exe'], names: ['paint', 'paint 3d'], hints: [] },
  esplora: { label: 'Esplora file', exe: ['explorer.exe'], names: ['esplora file', 'esplora', 'file explorer', 'explorer'], hints: [] },
  explorer: { label: 'Esplora file', exe: ['explorer.exe'], names: ['esplora file', 'esplora', 'file explorer', 'explorer'], hints: [] },
  impostazioni: { label: 'Impostazioni', exe: [], uri: 'ms-settings:', names: ['impostazioni', 'impostazioni di windows', 'settings'], hints: [] },
  settings: { label: 'Impostazioni', exe: [], uri: 'ms-settings:', names: ['impostazioni', 'impostazioni di windows', 'settings'], hints: [] },
  orologio: { label: 'Orologio', exe: [], uri: 'ms-clock:', names: ['orologio', 'clock'], hints: [] },
  clock: { label: 'Orologio', exe: [], uri: 'ms-clock:', names: ['orologio', 'clock'], hints: [] },
  spotify: { label: 'Spotify', exe: ['Spotify.exe'], uri: 'spotify:', names: ['spotify'], hints: ['Spotify\\Spotify.exe'] },
  browser: { label: 'Browser', exe: [], uri: 'https://www.google.it/', names: ['browser'], hints: [] },
  terminale: { label: 'Terminale', exe: ['wt.exe'], names: ['terminale', 'windows terminal', 'terminal'], hints: [] },
  terminal: { label: 'Terminale', exe: ['wt.exe'], names: ['terminale', 'windows terminal', 'terminal'], hints: [] },
  opera: {
    label: 'Opera',
    exe: ['opera.exe'],
    names: ['opera', 'opera browser'],
    hints: ['Opera\\opera.exe']
  },
  operagx: {
    label: 'Opera GX',
    exe: ['opera.exe', 'launcher.exe'],
    names: ['opera gx', 'operagx'],
    hints: ['Opera GX\\opera.exe', 'Opera GX\\launcher.exe']
  },
  brave: {
    label: 'Brave',
    exe: ['brave.exe'],
    names: ['brave', 'brave browser'],
    hints: ['BraveSoftware\\Brave-Browser\\Application\\brave.exe']
  },
  bravebrowser: {
    label: 'Brave',
    exe: ['brave.exe'],
    names: ['brave', 'brave browser'],
    hints: ['BraveSoftware\\Brave-Browser\\Application\\brave.exe']
  },
  steam: { label: 'Steam', exe: ['steam.exe'], names: ['steam'], hints: ['Steam\\steam.exe'] },
  discord: {
    label: 'Discord',
    exe: ['Discord.exe'],
    names: ['discord'],
    hints: ['Discord\\app-*\\Discord.exe', 'Discord\\Discord.exe']
  },
  bambu: {
    label: 'Bambu Studio',
    exe: ['bambu-studio.exe'],
    names: ['bambu studio', 'bambu', 'bambustudio'],
    hints: ['Bambu Studio\\bambu-studio.exe']
  },
  bambustudio: {
    label: 'Bambu Studio',
    exe: ['bambu-studio.exe'],
    names: ['bambu studio', 'bambu', 'bambustudio'],
    hints: ['Bambu Studio\\bambu-studio.exe']
  },
  chrome: {
    label: 'Google Chrome',
    exe: ['chrome.exe'],
    names: ['chrome', 'google chrome'],
    hints: ['Google\\Chrome\\Application\\chrome.exe']
  },
  googlechrome: {
    label: 'Google Chrome',
    exe: ['chrome.exe'],
    names: ['chrome', 'google chrome'],
    hints: ['Google\\Chrome\\Application\\chrome.exe']
  },
  edge: {
    label: 'Microsoft Edge',
    exe: ['msedge.exe'],
    names: ['edge', 'microsoft edge', 'msedge'],
    hints: ['Microsoft\\Edge\\Application\\msedge.exe']
  },
  microsoftedge: {
    label: 'Microsoft Edge',
    exe: ['msedge.exe'],
    names: ['edge', 'microsoft edge', 'msedge'],
    hints: ['Microsoft\\Edge\\Application\\msedge.exe']
  },
  firefox: {
    label: 'Mozilla Firefox',
    exe: ['firefox.exe'],
    names: ['firefox', 'mozilla firefox'],
    hints: ['Mozilla Firefox\\firefox.exe']
  },
  vscode: {
    label: 'Visual Studio Code',
    exe: ['Code.exe'],
    names: ['vscode', 'visual studio code', 'code'],
    hints: ['Programs\\Microsoft VS Code\\Code.exe', 'Microsoft VS Code\\Code.exe']
  },
  code: {
    label: 'Visual Studio Code',
    exe: ['Code.exe'],
    names: ['vscode', 'visual studio code', 'code'],
    hints: ['Programs\\Microsoft VS Code\\Code.exe', 'Microsoft VS Code\\Code.exe']
  }
}

const EXCLUDED_EXE =
  /^(?:unins\d*|uninstall|uninstaller|update|updater|setup|install(?:er)?|crashpad_handler|crashreporter|notification_helper|elevation_service|software_reporter_tool|steamerrorreporter\d*|gameoverlayui\d*|steamsysinfo)$/i

function envOf(options: AppResolverOptions) {
  return options.env || (process.env as Record<string, string | undefined>)
}

function tokensFor(id: string, alias?: AppAlias): string[] {
  const tokens = new Set<string>()
  const add = (value: string) => {
    const n = normalizeAppKey(value)
    if (n.length >= 3) tokens.add(n)
  }
  add(id)
  if (alias) {
    add(alias.label)
    alias.names.forEach(add)
    alias.exe.forEach((exe) => {
      add(exe.replace(/\.exe$/i, ''))
      add(exe)
    })
  }
  // Per "bambu_studio" aggiunge anche il token parziale "bambu".
  const raw = normalizeAppKey(id)
  if (raw.length > 6)
    for (const part of String(id).split(/[^a-zA-Z0-9]+/)) if (part.length >= 4) add(part)
  return [...tokens]
}

function tokenMatch(normalized: string, tokens: string[]): boolean {
  if (!normalized) return false
  for (const token of tokens) {
    if (normalized === token) return true
    if (normalized.length >= 4 && token.length >= 4 && (normalized.includes(token) || token.includes(normalized))) return true
  }
  return false
}

function pushUnique(out: AppCandidate[], candidate: AppCandidate) {
  const key = candidate.kind + '|' + path.resolve(candidate.target).toLowerCase() + '|' + candidate.args.join(' ')
  if (out.some((x) => (x.kind + '|' + (x.kind === 'exe' || x.kind === 'lnk' ? path.resolve(x.target).toLowerCase() : x.target) + '|' + x.args.join(' ')) === key)) return
  out.push(candidate)
}

function scoreCandidate(candidate: AppCandidate, tokens: string[], query: string): number {
  const base = candidate.kind === 'exe' ? 50 : candidate.kind === 'lnk' ? 30 : candidate.kind === 'uwp' ? 20 : 100
  const target = candidate.kind === 'exe' || candidate.kind === 'lnk' ? candidate.target : candidate.target
  const n = normalizeAppKey(path.basename(target).replace(/\.(exe|lnk)$/i, ''))
  let score = base
  if (n === query) score += 80
  else if (tokens.some((t) => n === t)) score += 55
  else if (tokens.some((t) => t.length >= 4 && (n.includes(t) || t.includes(n)) && n.length >= 4)) score += 30
  if (candidate.kind === 'uri') score += 40
  return score
}

function walkMatchedExes(
  dir: string,
  tokens: string[],
  maxDepth: number,
  depth: number,
  insideMatch: boolean,
  out: AppCandidate[],
  visited: Set<string>
) {
  if (depth > maxDepth) return
  let entries: fs.Dirent[]
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return
  }
  let real = dir
  try {
    real = fs.realpathSync(dir)
  } catch {}
  if (visited.has(real.toLowerCase())) return
  visited.add(real.toLowerCase())
  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (/^(?:node_modules|windowsapps|common files|modifiablewindowsapps|\$recycle\.bin|system volume information)$/i.test(entry.name)) continue
      const n = normalizeAppKey(entry.name)
      const matches = insideMatch || tokenMatch(n, tokens)
      if (matches) walkMatchedExes(full, tokens, maxDepth, depth + 1, true, out, visited)
      else if (depth === 0) {
        // Continua la ricerca solo nelle cartelle di primo livello il cui nome è pertinente.
        continue
      }
    } else if (insideMatch && /\.exe$/i.test(entry.name)) {
      const stem = entry.name.replace(/\.exe$/i, '')
      if (EXCLUDED_EXE.test(stem)) continue
      const n = normalizeAppKey(stem)
      if (!tokenMatch(n, tokens)) continue
      const rel = full.toLowerCase()
      if (/(?:\\windows\\|\\system32\\|\\winsxs\\|\\$recycle)/i.test(rel)) continue
      pushUnique(out, { kind: 'exe', target: full, args: [], source: 'directory' })
    }
  }
}

function expandHint(roots: string[], hint: string, out: AppCandidate[], source: string): boolean {
  for (const root of roots) {
    if (!root) continue
    const parts = hint.split(/[\\/]+/).filter(Boolean)
    let current = [root]
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i]
      const next: string[] = []
      if (part.includes('*')) {
        const re = new RegExp('^' + part.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$', 'i')
        for (const dir of current) {
          try {
            for (const name of fs.readdirSync(dir))
              if (re.test(name)) {
                const full = path.join(dir, name)
                try {
                  if (fs.statSync(full).isDirectory()) next.push(full)
                } catch {}
              }
          } catch {}
        }
      } else {
        for (const dir of current) {
          const full = path.join(dir, part)
          try {
            if (fs.existsSync(full)) next.push(full)
          } catch {}
        }
      }
      current = next
      if (!current.length) break
    }
    const exe = current.find((file) => /\.exe$/i.test(file) && fs.existsSync(file))
    if (exe) {
      pushUnique(out, { kind: 'exe', target: exe, args: [], source })
      return true
    }
  }
  return false
}

function defaultRegistryQuery(key: string): string | undefined {
  if (process.platform !== 'win32') return undefined
  try {
    const r = spawnSync('reg.exe', ['query', key, '/ve'], { windowsHide: true, timeout: 3000, encoding: 'utf8' })
    if (r.status !== 0 || !r.stdout) return undefined
    const value = r.stdout.match(/\s+REG_(?:EXPAND_)?SZ\s+(.+)$/im)?.[1]?.trim()
    if (!value) return undefined
    return value.replace(/^"|"$/g, '').replace(/^%([^%]+)%/, (_m, name) => envValue(String(name)) || _m)
  } catch {
    return undefined
  }
}

let cachedEnv: Record<string, string | undefined> = process.env
function envValue(name: string): string | undefined {
  return cachedEnv[name] ?? cachedEnv[name.toUpperCase()] ?? cachedEnv[name.toLowerCase()]
}

function scanStartMenu(roots: string[], tokens: string[], query: string, out: AppCandidate[]) {
  const walk = (dir: string, depth: number) => {
    if (depth > 4) return
    let entries: fs.Dirent[]
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(full, depth + 1)
      else if (/\.lnk$/i.test(entry.name)) {
        const n = normalizeAppKey(entry.name.replace(/\.lnk$/i, ''))
        if (n === query || tokens.some((t) => t.length >= 4 && n.includes(t)))
          pushUnique(out, { kind: 'lnk', target: full, args: [], source: 'start-menu' })
      }
    }
  }
  for (const root of roots) if (root) walk(root, 0)
}

function defaultListStartApps(): Promise<StartApp[]> {
  if (process.platform !== 'win32') return Promise.resolve([])
  return new Promise((resolve) => {
    try {
      execFile(
        path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
        [
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          "Get-StartApps | Select-Object Name,AppID | ConvertTo-Json -Compress"
        ],
        { windowsHide: true, timeout: 8000, maxBuffer: 2 * 1024 * 1024, encoding: 'utf8' },
        (error, stdout) => {
          if (error || !stdout) return resolve([])
          try {
            const raw = JSON.parse(stdout.trim())
            const rows = Array.isArray(raw) ? raw : [raw]
            resolve(
              rows
                .filter((x: any) => x && typeof x.Name === 'string' && typeof x.AppID === 'string')
                .map((x: any) => ({ name: x.Name, appId: x.AppID }))
            )
          } catch {
            resolve([])
          }
        }
      )
    } catch {
      resolve([])
    }
  })
}

export function findAppCandidatesSync(id: string, options: AppResolverOptions = {}): AppCandidate[] {
  const key = normalizeAppKey(id)
  if (!key) return []
  cachedEnv = envOf(options)
  const alias = APP_ALIASES[key]
  const tokens = tokensFor(id, alias)
  const out: AppCandidate[] = []
  const env = cachedEnv
  if (alias?.uri) pushUnique(out, { kind: 'uri', target: alias.uri, args: [], source: 'alias-uri' })
  const local = env.LOCALAPPDATA || ''
  const pf = env.ProgramFiles || env.PROGRAMFILES || ''
  const pf86 = env['ProgramFiles(x86)'] || env['PROGRAMFILES(X86)'] || ''
  const appData = env.APPDATA || ''
  const programData = env.ProgramData || env.PROGRAMDATA || ''
  const roots = [
    local && path.join(local, 'Programs'),
    pf,
    pf86,
    local
  ].filter(Boolean)

  // 1. Percorsi noti (inclusi app-* di Discord).
  if (alias)
    for (const hint of alias.hints) expandHint(roots, hint, out, 'known-path')

  // 2. PATH di sistema.
  const pathDirs = String(env.PATH || env.Path || '')
    .split(path.delimiter)
    .filter(Boolean)
  const exeNames = new Set<string>()
  if (alias) for (const exe of alias.exe) exeNames.add(exe.toLowerCase())
  exeNames.add(key + '.exe')
  for (const dir of pathDirs)
    for (const exe of exeNames) {
      const full = path.join(dir, exe)
      try {
        if (fs.existsSync(full) && fs.statSync(full).isFile())
          pushUnique(out, { kind: 'exe', target: full, args: [], source: 'path' })
      } catch {}
    }

  // 3. Scansione mirata delle cartelle installazione.
  const visited = new Set<string>()
  for (const root of [local && path.join(local, 'Programs'), pf, pf86].filter(Boolean)) {
    let entries: fs.Dirent[] = []
    try {
      entries = fs.readdirSync(root!, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.isSymbolicLink()) continue
      const n = normalizeAppKey(entry.name)
      if (tokenMatch(n, tokens)) walkMatchedExes(path.join(root!, entry.name), tokens, 4, 1, true, out, visited)
    }
  }
  // LOCALAPPDATA (es. Discord\app-1.x\Discord.exe) solo per cartelle pertinenti.
  if (local) {
    try {
      for (const entry of fs.readdirSync(local, { withFileTypes: true })) {
        if (!entry.isDirectory() || entry.isSymbolicLink() || /^programs$/i.test(entry.name)) continue
        if (tokenMatch(normalizeAppKey(entry.name), tokens))
          walkMatchedExes(path.join(local, entry.name), tokens, 3, 1, true, out, visited)
      }
    } catch {}
  }

  // 4. Registro App Paths (HKLM e HKCU).
  const registryQuery = options.registryQuery || defaultRegistryQuery
  for (const exe of exeNames) {
    for (const hive of ['HKLM', 'HKCU']) {
      const value = registryQuery(`${hive}\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\${exe}`)
      if (value) {
        try {
          if (fs.existsSync(value) && fs.statSync(value).isFile())
            pushUnique(out, { kind: 'exe', target: value, args: [], source: 'app-paths' })
        } catch {}
      }
    }
  }

  // 5. Scorciatoie del menu Start.
  scanStartMenu(
    [
      appData && path.join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
      programData && path.join(programData, 'Microsoft', 'Windows', 'Start Menu', 'Programs')
    ].filter(Boolean) as string[],
    tokens,
    key,
    out
  )

  return out.sort((a, b) => scoreCandidate(b, tokens, key) - scoreCandidate(a, tokens, key))
}

export async function findAppCandidates(id: string, options: AppResolverOptions = {}): Promise<AppCandidate[]> {
  const sync = findAppCandidatesSync(id, options)
  const key = normalizeAppKey(id)
  if (!key) return []
  cachedEnv = envOf(options)
  const alias = APP_ALIASES[key]
  const tokens = tokensFor(id, alias)
  const appPath = path.join(cachedEnv.SystemRoot || cachedEnv.windir || 'C:\\Windows', 'explorer.exe')
  try {
    const apps = await (options.listStartApps || defaultListStartApps)()
    for (const app of apps) {
      const n = normalizeAppKey(app.name)
      if (!(n === key || tokens.some((t) => t.length >= 4 && (n.includes(t) || t.includes(n))))) continue
      const target = appPath
      const args = ['shell:AppsFolder\\' + app.appId]
      if (!sync.some((c) => c.kind === 'uwp' && c.args.join(' ') === args.join(' ')))
        pushUnique(sync, { kind: 'uwp', target, args, source: 'start-apps' })
    }
  } catch {
    /* Get-StartApps non disponibile: restano i candidati da filesystem */
  }
  return sync.sort((a, b) => scoreCandidate(b, tokens, key) - scoreCandidate(a, tokens, key))
}
