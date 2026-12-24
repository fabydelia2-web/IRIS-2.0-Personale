import { desktopAlias, localPath, protectDesktop, SEARCH_ROOT } from './permissions'
// Real computer-access tools for Windows, registered in the shared ToolRegistry.
// Each tool performs a concrete operation; risk classification is handled upstream by ToolGateway.
import fs from 'node:fs/promises'
import fsSync from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { spawn } from 'node:child_process'
import { ocrImage } from './ocr'
import { Win32Input, calibratePoint, parseHotkey, type PhysicalDisplay } from './win32-input'
import type { ToolRegistry, ToolDef } from './tools'

export interface ExecResult {
  code: number
  stdout: string
  stderr: string
  timedOut?: boolean
}

export type Runner = (
  file: string,
  args: string[],
  opts: { timeout: number; cwd?: string; env?: NodeJS.ProcessEnv; signal?: AbortSignal }
) => Promise<ExecResult>

export const defaultRunner: Runner = (file, args, opts) =>
  new Promise((resolve) => {
    let stdout = '',
      stderr = '',
      timedOut = false
    if (opts.signal?.aborted) {
      resolve({ code: -1, stdout, stderr: 'Operazione annullata.' })
      return
    }
    const p = spawn(file, args, {
      cwd: opts.cwd,
      env: { ...process.env, ...opts.env },
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe']
    })
    const abort = () => p.kill()
    opts.signal?.addEventListener('abort', abort, { once: true })
    const timer = setTimeout(() => {
      timedOut = true
      p.kill()
    }, opts.timeout)
    p.stdout.setEncoding('utf8').on('data', (x) => {
      if (stdout.length < 2_000_000) stdout += x
    })
    p.stderr.setEncoding('utf8').on('data', (x) => {
      if (stderr.length < 200_000) stderr += x
    })
    p.once('error', (e) => {
      clearTimeout(timer)
      opts.signal?.removeEventListener('abort', abort)
      resolve({ code: -1, stdout, stderr: String(e.message || e), timedOut })
    })
    p.once('close', (code) => {
      clearTimeout(timer)
      opts.signal?.removeEventListener('abort', abort)
      resolve({ code: code ?? -1, stdout, stderr, timedOut })
    })
  })

export const powershellExe = () =>
  path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')

export interface PcOptions {
  workspace?: string
  runner?: Runner
  /** injected capture for OCR of the current screen (Electron desktopCapturer) */
  captureScreen?: () => Promise<string>
  /** opening an application (injected by the app; defaults to detached spawn / shell) */
  openApp?: (id: string) => Promise<any>
  /** opening a real file or folder (injected by the app: Electron shell.openPath / explorer) */
  openPath?: (target: string, select: boolean) => Promise<any>
  now?: () => number
  /** schermi in pixel fisici per la calibrazione delle coordinate desktop */
  displays?: () => PhysicalDisplay[]
  /** input Win32 iniettabile (test e agent) */
  input?: Win32Input
}

const textExt =
  /\.(txt|md|markdown|json|csv|log|ts|tsx|js|cjs|mjs|py|html|css|xml|yml|yaml|ini|cfg|conf|java|c|cpp|h|cs|sql|ps1|bat|cmd)$/i
const MAX_READ = 256 * 1024
const MAX_WRITE = 512 * 1024

export function excludedDirectory(dir: string, autonomous = false) {
  return (
    /(?:^|\\)(?:winsxs|windows\\(?:system32\\driverstore|servicing)|\$recycle\.bin|system volume information|node_modules|\.git)(?:\\|$)/i.test(
      dir
    ) ||
    (!autonomous && /(?:^|\\)(?:windows|programdata\\microsoft)(?:\\|$)/i.test(dir))
  )
}

async function everythingPath() {
  const dirs = [
    ...(process.env.PATH || '').split(';').map((d) => d.replace(/^"|"$/g, '')),
    path.join(os.homedir(), 'scoop', 'shims'),
    path.join(os.homedir(), 'AppData', 'Local', 'Programs', 'Everything'),
    ...Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ').flatMap((d) => [
      path.join(d + ':\\', 'Program Files', 'Everything'),
      path.join(d + ':\\', 'Program Files (x86)', 'Everything')
    ])
  ]
  const files = [...new Set(dirs.filter((d) => /^[a-z]:\\/i.test(d)).map((d) => path.join(d, 'es.exe')))]
  const found = await Promise.all(
    files.map(async (file) => {
      try {
        return (await fs.stat(file)).isFile() ? file : undefined
      } catch {
        return undefined
      }
    })
  )
  return found.find(Boolean)
}

// Script costante, senza interpolazione della ricerca utente e senza modifiche al registro.
async function registeredApps(runner: Runner, signal: AbortSignal) {
  const script = String.raw`
    [Console]::OutputEncoding = [Text.Encoding]::UTF8
    $ErrorActionPreference = 'SilentlyContinue'
    foreach ($root in 'HKLM:\SOFTWARE','HKLM:\SOFTWARE\WOW6432Node','HKCU:\SOFTWARE') {
      $base = "$root\Microsoft\Windows\CurrentVersion"
      foreach ($key in Get-ChildItem -LiteralPath "$base\App Paths") { $key.GetValue('') }
      foreach ($key in Get-ChildItem -LiteralPath "$base\Uninstall") {
        $key.GetValue('DisplayIcon')
        $key.GetValue('InstallLocation')
      }
    }
    foreach ($steam in 'HKCU:\Software\Valve\Steam','HKLM:\Software\Valve\Steam','HKLM:\Software\WOW6432Node\Valve\Steam') {
      $key = Get-ItemProperty -LiteralPath $steam
      $key.SteamExe
      $key.SteamPath
      $key.InstallPath
    }`
  const app = await runner(
    powershellExe(),
    ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')],
    { timeout: 1800, signal }
  )
  signal.throwIfAborted()
  return app.stdout
    .split(/\r?\n/)
    .map((s) =>
      s
        .trim()
        .replace(/,\s*-?\d+$/, '')
        .replace(/^"|"$/g, '')
        .replace(/\//g, '\\')
    )
    .filter((s) => /^[a-z]:\\/i.test(s))
}

export interface SearchOptions {
  /** Radici unità iniettate (test); in produzione vengono sondate A:\\..Z:\\. */
  drives?: string[]
  /** Cartelle di collegamenti .lnk iniettate (test); predefinite Menu Start e Desktop. */
  shortcutDirs?: string[]
  /** Cartelle utente per ricerche generiche (test); predefinite Desktop, Documenti e Download. */
  userDirs?: string[]
  /** Testo originale della richiesta, usato solo per riconoscere intenti come «giochi Steam». */
  userText?: string
}

function normalizeDir(value: string) {
  return path.win32.normalize(value).replace(/\\+$/, '')
}

/** Legge le librerie Steam reali da steamapps/libraryfolders.vdf (formato Valve KeyValues). */
export function steamLibrariesFromVdf(text: string) {
  const out: string[] = []
  for (const match of String(text || '').matchAll(/"path"\s+"((?:[^"\\]|\\.)*)"/gi)) {
    const value = match[1].replace(/\\\\/g, '\\').replace(/\//g, '\\')
    if (/^[a-z]:\\/i.test(value)) out.push(normalizeDir(path.win32.normalize(value)))
  }
  return [...new Set(out)]
}

async function steamLibraryDirs(roots: string[], steamAppsSeen: Set<string>) {
  const candidates = new Set<string>()
  const add = (value: string) => {
    if (/^[a-z]:\\/i.test(value)) candidates.add(normalizeDir(path.win32.normalize(value)))
  }
  for (const root of roots) {
    for (const sub of [
      'Steam',
      'SteamLibrary',
      'Games\\Steam',
      'Games\\SteamLibrary',
      'Program Files (x86)\\Steam',
      'Program Files\\Steam'
    ])
      add(path.join(root, sub))
  }
  add(path.join(os.homedir(), 'Steam'))
  add(path.join(os.homedir(), 'SteamLibrary'))
  const libraries = new Set<string>()
  for (const candidate of candidates) {
    try {
      await fs.access(path.join(candidate, 'steamapps'))
      libraries.add(candidate)
    } catch {}
    const vdf = path.join(candidate, 'steamapps', 'libraryfolders.vdf')
    try {
      const text = await fs.readFile(vdf, 'utf8')
      if (steamLibrariesFromVdf(text).length || /"libraryfolders"/i.test(text)) libraries.add(candidate)
      for (const library of steamLibrariesFromVdf(text)) libraries.add(library)
    } catch {}
  }
  for (const library of [...libraries]) steamAppsSeen.add(library.toLowerCase())
  return [...libraries]
}

// Cerca steamapps sotto una radice limitata (test o cartella utente) senza scandire l'intera unità.
async function findSteamLibraries(root: string, signal: AbortSignal) {
  const found = new Set<string>()
  const queue: Array<{ dir: string; depth: number }> = [{ dir: root, depth: 0 }]
  let seen = 0
  while (queue.length && seen < 1200) {
    signal.throwIfAborted()
    const current = queue.shift()!
    if (excludedDirectory(current.dir, true)) continue
    let entries
    try {
      entries = await fs.readdir(current.dir, { withFileTypes: true })
    } catch {
      continue
    }
    seen++
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.isSymbolicLink()) continue
      const full = path.join(current.dir, entry.name)
      if (/^steamapps$/i.test(entry.name)) found.add(normalizeDir(path.dirname(full)))
      else if (current.depth < 4) queue.push({ dir: full, depth: current.depth + 1 })
    }
  }
  return [...found]
}

function shortcutDirectories() {
  const home = os.homedir()
  return [
    ...new Set(
      [
        path.join(process.env.ProgramData || 'C:\\ProgramData', 'Microsoft\\Windows\\Start Menu\\Programs'),
        path.join(
          process.env.APPDATA || path.join(home, 'AppData\\Roaming'),
          'Microsoft\\Windows\\Start Menu\\Programs'
        ),
        path.join(home, 'Desktop'),
        path.join(process.env.PUBLIC || 'C:\\Users\\Public', 'Desktop'),
        desktopAlias('Desktop')
      ]
        .filter((d) => /^[a-z]:\\/i.test(d))
        .map(normalizeDir)
    )
  ]
}

async function scanShortcutFiles(dirs: string[]) {
  const queue = [...new Set(dirs.map(normalizeDir))]
  const files: string[] = []
  let visited = 0
  for (let i = 0; i < queue.length && files.length < 500 && visited < 4000; i++) {
    let entries
    try {
      entries = await fs.readdir(queue[i], { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      if (++visited > 4000) break
      if (entry.isSymbolicLink()) continue
      const full = path.join(queue[i], entry.name)
      if (entry.isDirectory()) {
        if (!excludedDirectory(full, true)) queue.push(full)
      } else if (entry.isFile() && /\.lnk$/i.test(entry.name)) {
        files.push(full)
        if (files.length >= 500) break
      }
    }
  }
  return files
}

// Legge il target locale di un collegamento Windows (.lnk) senza avviare PowerShell/COM.
function shortcutTarget(file: string): string | undefined {
  try {
    const buf = fsSync.readFileSync(file)
    if (buf.length < 76 || buf.readUInt32LE(0) !== 0x4c) return undefined
    const flags = buf.readUInt32LE(20)
    let offset = 76
    if (flags & 0x01) {
      if (offset + 2 > buf.length) return undefined
      offset += 2 + buf.readUInt16LE(offset)
    }
    if (!(flags & 0x02) || offset + 28 > buf.length) return undefined
    const start = offset
    const infoSize = buf.readUInt32LE(start)
    const headerSize = buf.readUInt32LE(start + 4)
    if (infoSize < 28 || start + infoSize > buf.length) return undefined
    const end = start + infoSize
    const readAnsi = (relative: number) => {
      const p = start + relative
      if (!relative || p < start + 28 || p >= end) return ''
      let e = p
      while (e < end && buf[e] !== 0) e++
      return buf.subarray(p, e).toString('latin1')
    }
    const readUnicode = (relative: number) => {
      const p = start + relative
      if (!relative || p < start + 28 || p + 1 >= end) return ''
      let e = p
      while (e + 1 < end && buf.readUInt16LE(e) !== 0) e += 2
      return buf.subarray(p, e).toString('utf16le')
    }
    let base = readAnsi(buf.readUInt32LE(start + 16))
    let suffix = readAnsi(buf.readUInt32LE(start + 24))
    if (headerSize >= 36 && infoSize >= 36) {
      const unicodeBase = readUnicode(buf.readUInt32LE(start + 28))
      const unicodeSuffix = readUnicode(buf.readUInt32LE(start + 32))
      if (unicodeBase) base = unicodeBase
      if (unicodeSuffix) suffix = unicodeSuffix
    }
    const target = (base + suffix).replace(/\//g, '\\')
    return /^[a-z]:\\/i.test(target) ? path.win32.normalize(target) : undefined
  } catch {
    return undefined
  }
}

function isGenericQuery(value: string) {
  const q = value
    .trim()
    .toLowerCase()
    .replace(/[?!]+$/g, '')
  if (!q || /^(?:\*|\*\.\*|\?+)$/.test(q)) return true
  return /^(?:(?:un|una|il|la|i|gli|le|dei|delle)\s+)?(?:file(?:\s+(?:casual[ei]|a\s+caso|qualsiasi|qualunque|random|(?:di\s+)?esempio))?|casual[ei]|a\s+caso|qualsiasi(?:\s+file)?|qualunque(?:\s+file)?|random|esempio|tutti(?:\s+i)?\s+file)(?:\s+.*)?$/i.test(
    q
  )
}

export async function searchFiles(
  args: { path?: string; query?: string; maxResults?: number },
  signal: AbortSignal,
  autonomous = false,
  runner: Runner = defaultRunner,
  options?: SearchOptions
) {
  signal.throwIfAborted()
  const base = localPath(args.path ?? SEARCH_ROOT, autonomous)
  const query = String(args.query ?? '')
    .trim()
    .toLowerCase()
  if (excludedDirectory(base, autonomous)) throw Error('Cartella di sistema esclusa dalla scansione.')
  const max = Math.min(80, Math.max(1, Math.floor(args.maxResults ?? 40)))
  const global = autonomous && !args.path
  const rootSearch = /^[a-z]:\\$/i.test(base)
  const home = normalizeDir(os.homedir()).toLowerCase()
  const normalizedBase = normalizeDir(base).toLowerCase()
  const homeOrUsers = normalizedBase === home || normalizedBase === path.win32.dirname(home).toLowerCase()
  const broadSearch = global || rootSearch || homeOrUsers
  const hits = new Map<string, string>()
  let examined = 0,
    inaccessible = 0
  const queryPattern = /[*?]/.test(query)
    ? new RegExp(
        '^' +
          query
            .replace(/[.+^${}()|[\]\\]/g, '\\$&')
            .replace(/\*/g, '.*')
            .replace(/\?/g, '.') +
          '$',
        'i'
      )
    : undefined
  const matches = (file: string) =>
    queryPattern
      ? queryPattern.test(path.basename(file))
      : path.basename(file).toLowerCase().includes(query)
  function inScope(file: string) {
    if (!/^[a-z]:\\/i.test(file) || excludedDirectory(file, autonomous)) return false
    if (broadSearch) return true
    const rel = path.relative(base, file)
    return !path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..\\')
  }
  function result(engine: string, partial = false) {
    const results = [...hits.values()].slice(0, max)
    return {
      base: global ? '*' : base,
      query,
      engine,
      count: results.length,
      results,
      examined,
      inaccessible,
      limited: partial || hits.size >= max || inaccessible > 0
    }
  }
  async function check(file: string) {
    if (!inScope(file)) return false
    try {
      const st = await fs.lstat(file)
      if (st.isSymbolicLink() || !st.isFile()) return false
      const real = await fs.realpath(file)
      return path.normalize(real).toLowerCase() === path.normalize(file).toLowerCase() ? real : false
    } catch {
      return false
    }
  }
  const collect = async (files: string[], requireMatch: boolean, signal: AbortSignal) => {
    const unique = [
      ...new Set(files.map((f) => path.normalize(f)).filter((f) => inScope(f) && (!requireMatch || matches(f))))
    ]
    for (let i = 0; i < unique.length && hits.size < max; i += 32) {
      signal.throwIfAborted()
      const batch = unique.slice(i, i + 32)
      const valid = await Promise.all(batch.map(check))
      for (const file of valid) if (file) hits.set(file.toLowerCase(), file)
    }
    signal.throwIfAborted()
  }
  async function fastUserFiles(signal: AbortSignal) {
    const dirs = [
      ...new Set(
        (
          options?.userDirs !== undefined
            ? options.userDirs
            : [desktopAlias('Desktop'), path.join(os.homedir(), 'Documents'), path.join(os.homedir(), 'Downloads')]
        )
          .filter((d) => typeof d === 'string' && /^[a-z]:\\/i.test(d))
          .map((d) => normalizeDir(path.win32.normalize(d)))
      )
    ]
    const generic = isGenericQuery(query)
    const lists = await Promise.all(
      dirs.map(async (dir) => {
        if (excludedDirectory(dir, autonomous) || (!autonomous && !/^c:\\/i.test(dir))) return []
        try {
          const entries = await fs.readdir(dir, { withFileTypes: true })
          const files: string[] = []
          for (const entry of entries) {
            if (!entry.isFile() || entry.isSymbolicLink()) continue
            if (/^(?:desktop\.ini|thumbs\.db|\.ds_store)$/i.test(entry.name)) continue
            if (!generic && !matches(entry.name)) continue
            const full = path.join(dir, entry.name)
            if (!/^[a-z]:\\/i.test(full) || excludedDirectory(full, autonomous)) continue
            if (!autonomous && !/^c:\\/i.test(full)) continue
            files.push(full)
            if (files.length >= max) break
          }
          return files
        } catch {
          return []
        }
      })
    )
    signal.throwIfAborted()
    const ordered: string[] = []
    for (let i = 0; ordered.length < max && lists.some((list) => i < list.length); i++)
      for (const list of lists) if (list[i]) ordered.push(list[i])
    const candidates = ordered.slice(0, max)
    const valid = await Promise.all(
      candidates.map(async (file) => {
        try {
          const st = await fs.lstat(file)
          return !st.isSymbolicLink() && st.isFile() ? path.normalize(file) : ''
        } catch {
          return ''
        }
      })
    )
    examined += candidates.length
    for (const file of valid) if (file) hits.set(file.toLowerCase(), file)
    return result('Cartelle utente', true)
  }
  // Anche un volume rimovibile o di rete non rispondente deve lasciare tempo al gateway.
  const budget = AbortSignal.timeout(30000)
  const stop = AbortSignal.any([signal, budget])
  let interrupt: () => void
  const interrupted = new Promise<never>((_, reject) => {
    interrupt = () => reject(stop.reason)
    stop.addEventListener('abort', interrupt, { once: true })
  })
  try {
    return await Promise.race([scan(stop), interrupted])
  } catch (e) {
    signal.throwIfAborted()
    if (budget.aborted) return result('Scansione', true)
    throw e
  } finally {
    stop.removeEventListener('abort', interrupt!)
  }

  async function scan(signal: AbortSignal) {
    const wildcard = /[*?]/.test(query)
    const exeQuery = /\.exe$/i.test(query) && !/[\\/]/.test(query)
    const steamGamesQuery = /\b(?:giochi(?:\s+(?:di|su))?\s+steam|steam\s+games?|libreria\s+steam|steam\s*library|steamapps(?:\s+common)?|steam\s+installati)\b/i.test(
      query + ' ' + String(options?.userText || '')
    )
    if (!exeQuery && (isGenericQuery(query) || wildcard)) return await fastUserFiles(signal)
    let driveRoots: string[] | undefined
    const getDriveRoots = async () => {
      if (driveRoots) return driveRoots
      if (options?.drives) {
        driveRoots = [
          ...new Set(
            options.drives
              .map((d) => path.win32.normalize(d))
              .filter((d) => /^[a-z]:\\/i.test(d) || path.isAbsolute(d))
          )
        ]
        return driveRoots
      }
      driveRoots = (
        await Promise.all(
          Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ', async (d) => {
            const drive = d + ':\\'
            let timer: ReturnType<typeof setTimeout> | undefined
            try {
              return await Promise.race([
                fs.access(drive).then(() => drive),
                new Promise<string>((resolve) => {
                  timer = setTimeout(() => {
                    inaccessible++
                    resolve('')
                  }, 750)
                })
              ])
            } catch {
              return ''
            } finally {
              clearTimeout(timer)
            }
          })
        )
      ).filter(Boolean)
      return driveRoots
    }
    const fastScoped = (file: string) =>
      /^[a-z]:\\/i.test(file) &&
      !excludedDirectory(file, autonomous) &&
      (inScope(file) || (exeQuery && (autonomous || /^c:\\/i.test(file))))
    const collectFast = async (files: string[], requireMatch: boolean, signal: AbortSignal) => {
      const unique = [
        ...new Set(
          files
            .map((f) => path.normalize(f))
            .filter((f) => fastScoped(f) && (!requireMatch || matches(f)))
        )
      ]
      for (let i = 0; i < unique.length && hits.size < max; i += 32) {
        signal.throwIfAborted()
        const batch = unique.slice(i, i + 32)
        const valid = await Promise.all(
          batch.map(async (file) => {
            try {
              const st = await fs.lstat(file)
              if (st.isSymbolicLink() || !st.isFile()) return false
              const real = await fs.realpath(file)
              if (path.normalize(real).toLowerCase() !== path.normalize(file).toLowerCase()) return false
              if (exeQuery && !autonomous && !broadSearch) localPath(file, false)
              return real
            } catch {
              return false
            }
          })
        )
        for (const file of valid) if (file) hits.set(file.toLowerCase(), file)
      }
      signal.throwIfAborted()
    }
    const instantLookup = async (signal: AbortSignal) => {
      const lookupRoots = await getDriveRoots()
      signal.throwIfAborted()
      const userDirs: string[] = []
      const userName = path.basename(os.homedir())
      await Promise.all(
        lookupRoots.map(async (d) => {
          const users = path.join(d, 'Users')
          const names = new Set([userName])
          try {
            for (const entry of await fs.readdir(users, { withFileTypes: true })) {
              if (entry.isDirectory() && !entry.isSymbolicLink()) names.add(entry.name)
            }
          } catch {}
          for (const name of names)
            for (const sub of ['AppData\\Local', 'AppData\\Local\\Programs', 'Desktop', 'Documents', 'Downloads'])
              userDirs.push(path.join(users, name, sub))
        })
      )
      signal.throwIfAborted()
      const standard = [
        ...lookupRoots.flatMap((d) =>
          [
            'Program Files',
            'Program Files (x86)',
            'Steam',
            'SteamLibrary',
            'Games',
            'Users',
            'AppData\\Local'
          ].map((x) => path.join(d, x))
        ),
        ...userDirs,
        ...['AppData\\Local', 'AppData\\Local\\Programs', 'Desktop', 'Documents', 'Downloads'].map((x) =>
          path.join(os.homedir(), x)
        ),
        desktopAlias('Desktop'),
        ...(process.env.LOCALAPPDATA ? [process.env.LOCALAPPDATA] : [])
      ]
      const steamApps = new Set<string>()
      const steamLibs = await steamLibraryDirs(lookupRoots, steamApps)
      signal.throwIfAborted()
      const dirs = [...new Set([...standard, ...steamLibs, ...lookupRoots].map((d) => path.normalize(d)).filter(fastScoped))]
      const stem = query.replace(/\.exe$/i, '')
      if (
        /^[\p{L}\d_][\p{L}\d_. +()-]*$/u.test(stem) &&
        !/[. ]$/.test(stem) &&
        !/^(?:con|nul|prn|aux|com\d|lpt\d)(?:\.|$)/i.test(stem)
      ) {
        const exe = stem + '.exe'
        const candidates = dirs.flatMap((d) => {
          const list = [path.join(d, stem, exe), path.join(d, exe), path.join(d, query)]
          if (/(?:^|\\)(?:steam|steamlibrary)$/i.test(d) || steamApps.has(d.toLowerCase()))
            list.push(path.join(d, 'steamapps', 'common', stem, exe))
          return list
        })
        if (exeQuery && steamLibs.length) {
          const compact = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, '')
          const wanted = compact(stem)
          for (const library of steamLibs) {
            const common = path.join(library, 'steamapps', 'common')
            try {
              const entries = await fs.readdir(common, { withFileTypes: true })
              for (const entry of entries.slice(0, 250)) {
                if (!entry.isDirectory() || entry.isSymbolicLink()) continue
                const folder = compact(entry.name)
                if (!folder.includes(wanted) && !(folder.length >= 3 && wanted.includes(folder))) continue
                const gameDir = path.join(common, entry.name)
                try {
                  for (const gameFile of await fs.readdir(gameDir, { withFileTypes: true })) {
                    if (gameFile.isFile() && matches(gameFile.name) && /\.exe$/i.test(gameFile.name))
                      candidates.push(path.join(gameDir, gameFile.name))
                  }
                } catch {}
              }
            } catch {}
          }
        }
        await collectFast([...new Set(candidates)], true, signal)
        if (hits.size) return result('Percorsi standard', true)
        if (!path.extname(query) || query.endsWith('.exe')) {
          let apps: string[] = []
          try {
            apps = await registeredApps(runner, signal)
          } catch (e) {
            if (signal.aborted) throw e
          }
          signal.throwIfAborted()
          await collectFast(
            apps.flatMap((f) => (f.toLowerCase().endsWith('.exe') ? [f] : [path.join(f, exe)])),
            true,
            signal
          )
          if (hits.size) return result('Registro', true)
        }
      } else if (exeQuery) {
        let apps: string[] = []
        try {
          apps = await registeredApps(runner, signal)
        } catch (e) {
          if (signal.aborted) throw e
        }
        signal.throwIfAborted()
        await collectFast(
          apps.filter((f) => /\.exe$/i.test(f)),
          true,
          signal
        )
        if (hits.size) return result('Registro', true)
      }
      const linkDirs = options?.shortcutDirs !== undefined ? options.shortcutDirs : shortcutDirectories()
      if (linkDirs.length) {
        const links = await scanShortcutFiles(linkDirs)
        signal.throwIfAborted()
        const selected: string[] = []
        for (const link of links) {
          const linkMatch = matches(link)
          const target = shortcutTarget(link)
          const targetMatch = !!target && matches(target)
          if (linkMatch) selected.push(link)
          if (target && (targetMatch || linkMatch)) selected.push(target)
        }
        if (selected.length) {
          await collectFast(selected, false, signal)
          if (hits.size) return result('Collegamenti', true)
        }
      }
      return undefined
    }
    const steamGamesLookup = async (signal: AbortSignal) => {
      const roots = broadSearch ? await getDriveRoots() : [base]
      const libraries = new Set<string>(await steamLibraryDirs(roots, new Set()))
      if (!broadSearch) {
        for (const library of await findSteamLibraries(base, signal)) libraries.add(library)
      }
      if (!libraries.size) {
        try {
          const apps = await registeredApps(runner, signal)
          for (const app of apps) {
            if (/\\steam(?:\.exe)?$/i.test(app)) {
              const dir = /\.exe$/i.test(app) ? path.dirname(app) : app
              if (/^[a-z]:\\/i.test(dir)) libraries.add(normalizeDir(path.win32.normalize(dir)))
            }
          }
        } catch (e) {
          if (signal.aborted) throw e
        }
      }
      for (const library of libraries) {
        signal.throwIfAborted()
        const common = path.join(library, 'steamapps', 'common')
        let entries
        try {
          entries = await fs.readdir(common, { withFileTypes: true })
        } catch {
          continue
        }
        const games = entries
          .filter((entry) => entry.isDirectory() && !entry.isSymbolicLink())
          .map((entry) => path.join(common, entry.name))
          .sort((a, b) => a.localeCompare(b))
        if (!games.length) continue
        if (inScope(common)) hits.set(common.toLowerCase(), common)
        for (const game of games) {
          if (!inScope(game)) continue
          hits.set(game.toLowerCase(), game)
          if (hits.size >= max) break
        }
        if (hits.size >= max) break
      }
      if (hits.size) return result('Steam', true)
      return undefined
    }
    let instantDone = false
    if (steamGamesQuery && !exeQuery) {
      const found = await steamGamesLookup(signal)
      if (found) return found
    }
    if (exeQuery && !broadSearch) {
      instantDone = true
      const found = await instantLookup(signal)
      if (found) return found
    }
    if ((autonomous || broadSearch) && !/^[-/]|["|<>:!*\r\n]/.test(query)) {
      const cli = runner === defaultRunner ? await everythingPath() : 'es.exe'
      signal.throwIfAborted()
      if (cli) {
        let indexed: ExecResult | undefined
        try {
          indexed = await runner(
            cli,
            ['-n', String(max), ...(broadSearch ? [] : ['-path', base]), query],
            { timeout: 1000, signal }
          )
        } catch (e) {
          if (signal.aborted) throw e
        }
        signal.throwIfAborted()
        if (indexed && indexed.code === 0 && !indexed.timedOut) {
          for (const raw of indexed.stdout.split(/\r?\n/)) {
            const f = path.normalize(raw)
            if (!inScope(f) || !matches(f)) continue
            if (!autonomous && !broadSearch) {
              try {
                localPath(f)
              } catch {
                continue
              }
            }
            hits.set(f.toLowerCase(), f)
            if (hits.size >= max) break
          }
          if (hits.size) return result('Everything')
        }
      }
    }
    const roots = broadSearch ? await getDriveRoots() : [base]
    if (!instantDone && (broadSearch || exeQuery)) {
      const found = await instantLookup(signal)
      if (found) return found
    }
    if (exeQuery && wildcard) return await fastUserFiles(signal)
    const queue = [...roots],
      windows: string[] = []
    let head = 0
    while (head < queue.length || windows.length) {
      signal.throwIfAborted()
      if (head === queue.length) {
        for (const dir of windows) queue.push(dir)
        windows.length = 0
      }
      const dirs = queue.slice(head, head + 12)
      head += dirs.length
      const batches = await Promise.all(
        dirs.map(async (dir) => {
          try {
            return await fs.readdir(dir, { withFileTypes: true })
          } catch (e) {
            if (!broadSearch && dir === base) throw e
            inaccessible++
            return []
          }
        })
      )
      const next: string[] = []
      for (const [i, entries] of batches.entries()) {
        signal.throwIfAborted()
        for (const entry of entries) {
          if (entry.isSymbolicLink()) continue
          const full = path.join(dirs[i], entry.name)
          if (entry.isDirectory()) {
            if (excludedDirectory(full, autonomous)) continue
            if (/^windows$/i.test(entry.name)) windows.push(full)
            else next.push(full)
          }
          examined++
          if (matches(entry.name)) {
            hits.set(full.toLowerCase(), full)
            if (hits.size >= max) return result('Scansione', true)
          }
        }
      }
      const rank = (f: string) =>
        /\\(?:users|program files(?: \(x86\))?|steam|steamlibrary|games|desktop|downloads|documents|appdata\\local)$/i.test(
          f
        )
          ? 0
          : 1
      next.sort((a, b) => rank(a) - rank(b))
      for (const f of next) queue.push(f)
      if (head > 8192) {
        queue.splice(0, head)
        head = 0
      }
    }
    return result('Scansione')
  }
}

function clip(s: string, n = 14000) {
  return s.length > n ? s.slice(0, n) + '\n…[troncato]' : s
}

function parseJsonLoose(out: string): any {
  const t = out.trim()
  if (!t) return null
  try {
    return JSON.parse(t)
  } catch {
    const start =
      t.indexOf('[') >= 0 && (t.indexOf('{') < 0 || t.indexOf('[') < t.indexOf('{'))
        ? t.indexOf('[')
        : t.indexOf('{')
    if (start < 0) return null
    const end = Math.max(t.lastIndexOf(']'), t.lastIndexOf('}'))
    try {
      return JSON.parse(t.slice(start, end + 1))
    } catch {
      return null
    }
  }
}

function diskState(file: string) {
  const exists = fsSync.existsSync(file)
  try {
    const stat = fsSync.lstatSync(file)
    return { exists: true, bytes: stat.size, directory: stat.isDirectory() }
  } catch (e: any) {
    return { exists, error: e.code === 'ENOENT' ? undefined : e.message }
  }
}

function makeWritable(file: string) {
  const stat = fsSync.lstatSync(file, { throwIfNoEntry: false })
  if (stat && !stat.isSymbolicLink() && !(stat.mode & 0o200)) fsSync.chmodSync(file, stat.mode | 0o200)
}

export function registerPcTools(registry: ToolRegistry, options: PcOptions = {}) {
  const runner = options.runner || defaultRunner
  const workspace = options.workspace || 'C:\\'
  const now = options.now || (() => Date.now())
  const ps = (command: string, timeout = 15000, signal?: AbortSignal, env?: NodeJS.ProcessEnv) =>
    runner(powershellExe(), ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', command], {
      timeout,
      signal,
      ...(env ? { env } : {})
    })
  const add = (def: ToolDef) => registry.register(def, 'builtin')

  add({
    name: 'pc_list',
    description: 'Elenca file e cartelle sulle unità autorizzate. Per il Desktop usa desktop\\nomefile oppure C:\\Users\\Public\\Desktop\\nomefile: IRIS risolve il percorso nel Desktop dell’utente.',
    category: 'file',
    agent: 'File Agent',
    params: { path: { type: 'string', description: 'Cartella assoluta', required: true } },
    async run(args, ctx) {
      const dir = localPath(args.path, ctx.autonomous)
      const entries = await fs.readdir(dir, { withFileTypes: true })
      const out = []
      for (const e of entries.slice(0, 400)) {
        if (e.name.startsWith('$') || e.name === 'System Volume Information') continue
        let size = 0,
          modified = 0
        try {
          const st = await fs.lstat(path.join(dir, e.name))
          size = st.size
          modified = st.mtimeMs
        } catch {}
        out.push({
          name: e.name,
          type: e.isDirectory() ? 'dir' : e.isSymbolicLink() ? 'link' : 'file',
          size,
          modified
        })
      }
      return { path: dir, count: entries.length, entries: out, truncated: entries.length > 400 }
    }
  })

  add({
    name: 'pc_read',
    description: 'Legge un file di testo (massimo 256 KB). Il percorso desktop\\... o C:\\Users\\Public\\Desktop\\... viene risolto nel Desktop dell’utente.',
    category: 'file',
    agent: 'File Agent',
    params: { path: { type: 'string', description: 'File da leggere', required: true } },
    async run(args, ctx) {
      const f = localPath(args.path, ctx.autonomous)
      const st = await fs.stat(f)
      if (!st.isFile()) throw Error('Non è un file.')
      if (st.size > MAX_READ) throw Error('File troppo grande per la lettura diretta (massimo 256 KB).')
      const buf = await fs.readFile(f)
      if (buf.includes(0)) throw Error('Il file sembra binario. Per immagini e PDF usa gli allegati.')
      return { path: f, size: buf.length, content: clip(buf.toString('utf8'), 28000) }
    }
  })

  add({
    name: 'pc_search',
    description:
      'Cerca file e cartelle per nome. Per una ricerca generica usa * o casuale: restituisce subito i primi file reali di Desktop, Documenti e Download. Le ricerche .exe usano sempre registro, collegamenti e percorsi standard. Ometti path per cercare su tutte le unità in Autonomia Totale, altrimenti su C:.',
    category: 'file',
    agent: 'File Agent',
    risk: 'read',
    timeoutMs: 120000,
    params: {
      path: { type: 'string', description: 'Radice facoltativa', minLength: 3 },
      query: { type: 'string', description: 'Testo nel nome; vuoto, * o casuale per i primi file utente', maxLength: 255 },
      maxResults: { type: 'number', description: 'Numero massimo di risultati (1-80)', min: 1, max: 80 }
    },
    preview: (args) => ({ cartella: args.path || SEARCH_ROOT, nome: args.query ?? '' }),
    async run(args, ctx) {
      return searchFiles(args, ctx.signal, ctx.autonomous, runner, { userText: ctx.userText })
    }
  })

  add({
    name: 'pc_write',
    description: 'Scrive un file di testo (dentro C:\\IRIS è ordinario, altrove richiede conferma). Il Desktop pubblico e desktop\\... vengono risolti nel Desktop dell’utente.',
    category: 'file',
    agent: 'File Agent',
    params: {
      path: { type: 'string', description: 'File da scrivere', required: true, minLength: 4, maxLength: 32767 },
      content: { type: 'string', description: 'Contenuto testuale', required: true, maxLength: MAX_WRITE },
      overwrite: { type: 'boolean', description: 'Sovrascrivi se esiste' }
    },
    risk: 'write',
    preview: (args) => ({
      azione: args.overwrite ? 'Scrittura/sovrascrittura file' : 'Creazione file',
      percorso: path.resolve(desktopAlias(args.path)),
      byte: Buffer.byteLength(args.content || '', 'utf8'),
      contenutoAnteprima: String(args.content || '').slice(0, 1200),
      troncato: String(args.content || '').length > 1200
    }),
    async run(args, ctx) {
      const f = localPath(args.path, ctx.autonomous)
      protectDesktop(f)
      const content = String(args.content ?? '')
      if (Buffer.byteLength(content, 'utf8') > MAX_WRITE) throw Error('Contenuto troppo grande (massimo 512 KB).')
      const before = diskState(f)
      if (before.exists && !args.overwrite) throw Error('File esistente. Specifica overwrite per sovrascriverlo.')
      const bytes = Buffer.from(content)
      try {
        await fs.mkdir(path.dirname(f), { recursive: true })
        ctx.signal?.throwIfAborted()
        if (args.overwrite) makeWritable(f)
        fsSync.writeFileSync(f, bytes, { flag: args.overwrite ? 'w' : 'wx' })
        const after = diskState(f)
        const verified = after.exists && after.bytes === bytes.length && fsSync.readFileSync(f).equals(bytes)
        return { path: f, bytes: bytes.length, before, after, saved: verified, verified,
          ...(!verified && { error: 'Il contenuto riletto non coincide con quello richiesto.' }) }
      } catch (e: any) {
        return { path: f, before, after: diskState(f), saved: false, verified: false, error: e.message }
      }
    }
  })

  for (const name of ['pc_mkdir', 'pc_copy', 'pc_move']) {
    const mkdir = name === 'pc_mkdir'
    const move = name === 'pc_move'
    add({
      name, category: 'file', agent: 'File Agent', risk: move ? 'sensitive' : 'write',
      description: mkdir ? 'Crea una cartella e i genitori mancanti.' :
        (move ? 'Sposta' : 'Copia') + ' file o cartella senza sovrascrivere. Specifica il percorso finale completo.',
      params: {
        path: { type: 'string', required: true, description: 'Percorso assoluto' },
        ...(!mkdir && { destination: { type: 'string' as const, required: true, description: 'Destinazione' } })
      },
      async run(args, ctx) {
        const src = localPath(args.path, ctx.autonomous)
        const dest = mkdir ? src : localPath(args.destination, ctx.autonomous)
        if (mkdir) await fs.mkdir(dest, {recursive:true})
        else {
          if (diskState(dest).exists) throw Error('Destinazione già esistente.')
          const copy = () => fs.cp(src, dest, { recursive:true, force:false, errorOnExist:true, verbatimSymlinks:true })
          if (!move) await copy()
          else try { await fs.rename(src, dest) }
          catch (e: any) {
            if (e.code !== 'EXDEV') throw e
            await copy()
            ctx.signal?.throwIfAborted()
            await fs.rm(src, {recursive:true})
          }
        }
        const after = diskState(dest)
        const source = move && diskState(src)
        return { path: dest, after, verified: after.exists && (!mkdir || after.directory) &&
          (!source || (!source.exists && !source.error)) }
      }
    })
  }

  add({
    name: 'pc_delete',
    description: 'Elimina un file o una cartella (definitivamente, senza conferma in Autonomia Totale). I percorsi desktop\\... e C:\\Users\\Public\\Desktop\\... indicano il Desktop dell’utente.',
    category: 'file',
    agent: 'File Agent',
    params: {
      path: {
        type: 'string',
        description: 'Percorso da eliminare',
        required: true,
        minLength: 3,
        maxLength: 32767
      },
      recursive: { type: 'boolean', description: 'Elimina anche il contenuto di una cartella' }
    },
    risk: 'sensitive',
    preview: (args) => ({
      azione: 'Eliminazione',
      percorso: path.resolve(desktopAlias(args.path)),
      ricorsiva: args.recursive === true
    }),
    async run(args, ctx) {
      const f = localPath(args.path, ctx.autonomous)
      protectDesktop(f)
      if (!ctx.autonomous && f.length <= 4) throw Error('Percorso troppo importante per essere eliminato.')
      const before = diskState(f)
      try {
        const st = fsSync.lstatSync(f)
        if (st.isDirectory() && !ctx.autonomous && !args.recursive) throw Error('Serve recursive per eliminare la cartella.')
        makeWritable(f)
        fsSync.rmSync(f, { recursive: true, force: true })
        const after = diskState(f)
        const verified = !fsSync.existsSync(f) && after.exists === false && !after.error
        return { path: f, before, after, verified, deleted: verified,
          ...(!verified && { error: after.error || 'Percorso ancora presente dopo la rimozione.' }) }
      } catch (e: any) {
        return { path: f, before, after: diskState(f), verified: false, deleted: false, error: e.message }
      }
    }
  })

  add({
    name: 'pc_info',
    description: 'Legge hardware e sistema: CPU, GPU, RAM, disco, sistema operativo',
    category: 'system',
    agent: 'Resource Agent',
    params: {},
    async run(args, ctx) {
      const cpus = os.cpus()
      const script =
        "$ErrorActionPreference='SilentlyContinue';$os=Get-CimInstance Win32_OperatingSystem;$cpu=Get-CimInstance Win32_Processor|Select-Object -First 1;$gpu=@(Get-CimInstance Win32_VideoController|ForEach-Object{$_.Name});$disk=@(Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3'|ForEach-Object{@{id=$_.DeviceID;sizeGB=[math]::Round($_.Size/1GB,1);freeGB=[math]::Round($_.FreeSpace/1GB,1)}});@{os=$os.Caption;version=$os.Version;cpu=$cpu.Name;cores=$cpu.NumberOfCores;threads=$cpu.NumberOfLogicalProcessors;gpu=$gpu;disks=$disk}|ConvertTo-Json -Depth 5 -Compress"
      const r = await ps(script, 15000, ctx.signal)
      const j = parseJsonLoose(r.stdout) || {}
      const nvidia = await runner(
        'nvidia-smi',
        ['--query-gpu=name,memory.total,memory.free', '--format=csv,noheader,nounits'],
        { timeout: 3000, signal: ctx.signal }
      )
      const gpuMemory =
        nvidia.code === 0 && !nvidia.timedOut
          ? nvidia.stdout
              .trim()
              .split(/\r?\n/)
              .map((line) => {
                const [name, total, free] = line.split(',').map((x) => x.trim())
                return {
                  name,
                  totalMB: Number(total) || null,
                  freeMB: Number.isFinite(Number(free)) ? Number(free) : null
                }
              }).filter(row => row.name && row.totalMB && row.totalMB > 0)
          : []
      return {
        cpu: String(j.cpu || cpus[0]?.model || 'CPU'),
        cores: Number(j.cores) || cpus.length,
        threads: Number(j.threads) || cpus.length,
        gpu: Array.isArray(j.gpu) ? j.gpu : j.gpu ? [String(j.gpu)] : [],
        ramGB: Math.round((os.totalmem() / 2 ** 30) * 10) / 10,
        freeRamGB: Math.round((os.freemem() / 2 ** 30) * 10) / 10,
        os: j.os || os.type() + ' ' + os.release(),
        version: j.version || os.release(),
        disks: Array.isArray(j.disks) ? j.disks : j.disks ? [j.disks] : [],
        gpuMemory,
        source: gpuMemory.length ? 'Windows CIM + Node os + nvidia-smi' : 'Windows CIM + Node os'
      }
    }
  })

  add({
    name: 'pc_processes',
    description: 'Elenca i processi principali per uso di CPU o memoria',
    category: 'system',
    agent: 'Diagnostic Agent',
    params: { top: { type: 'number', description: 'Quanti processi (1-40)' } },
    async run(args, ctx) {
      const top = Math.max(1, Math.min(40, Math.floor(Number(args.top) || 12)))
      const script = `Get-Process | Sort-Object CPU -Descending | Select-Object -First ${top} Id,ProcessName,@{n='cpuSec';e={[math]::Round($_.CPU,1)}},@{n='ramMB';e={[math]::Round($_.WorkingSet64/1MB,1)}} | ConvertTo-Json -Compress`
      const r = await ps(script, 12000, ctx.signal)
      if (r.timedOut || r.code !== 0) throw Error(r.timedOut ? 'Timeout elenco processi.' : 'Elenco processi non disponibile.')
      const j = parseJsonLoose(r.stdout)
      if (!j) throw Error('Risposta elenco processi non valida.')
      const list = (Array.isArray(j) ? j : j ? [j] : []).map((p: any) => ({
        pid: p.Id,
        name: p.ProcessName,
        cpuSec: p.cpuSec,
        ramMB: p.ramMB
      }))
      return { count: list.length, processes: list }
    }
  })

  add({
    name: 'pc_kill',
    description: 'Termina un processo (richiede conferma)',
    category: 'system',
    agent: 'Task Manager Agent',
    params: { pid: { type: 'number', description: 'ID processo', required: true } },
    async run(args, ctx) {
      const pid = Math.floor(args.pid)
      if (pid <= 4) throw Error('PID protetto.')
      process.kill(pid)
      return { pid, stopped: true }
    }
  })

  add({
    name: 'pc_open_path',
    description:
      'Apre un file o una cartella reale verificandone prima l’esistenza su disco (es. C:\\Users\\...\\file.pdf o C:\\Giochi). Usa questo strumento per i percorsi, non pc_open_app. Con select apre Esplora file selezionando l’elemento.',
    category: 'desktop',
    agent: 'Desktop Agent',
    params: {
      path: { type: 'string', description: 'Percorso reale di file o cartella', required: true, minLength: 1, maxLength: 32767 },
      select: { type: 'boolean', description: 'Se true apre Esplora file selezionando il percorso' }
    },
    async run(args, ctx) {
      const raw = String(args.path ?? '').trim()
      if (!raw) throw Error('Percorso richiesto.')
      const expanded = /^~(?=[\\/]|$)/.test(raw) ? path.join(os.homedir(), raw.slice(1)) : raw
      const resolved = localPath(expanded, ctx.autonomous === true, true)
      if (!fsSync.existsSync(resolved)) throw Error('Percorso non trovato: ' + resolved)
      let directory = false
      try {
        directory = fsSync.statSync(resolved).isDirectory()
      } catch {}
      const select = args.select === true
      let opened: any
      if (options.openPath) opened = await options.openPath(resolved, select)
      else {
        await new Promise<void>((ok, fail) => {
          const child = spawn('explorer.exe', select ? ['/select,', resolved] : [resolved], {
            detached: true,
            stdio: 'ignore',
            windowsHide: true
          })
          child.once('error', fail)
          child.once('spawn', () => {
            child.unref()
            ok()
          })
        })
        opened = { ok: true }
      }
      const failure =
        opened === false
          ? 'Apertura non riuscita.'
          : typeof opened === 'string'
            ? opened.trim()
            : opened && typeof opened === 'object' && (opened.ok === false || opened.error)
              ? String(opened.error || 'Apertura non riuscita.')
              : ''
      if (failure) throw Error(failure)
      return { path: resolved, name: path.win32.basename(resolved), directory, select, opened: true, verified: true }
    }
  })

  add({
    name: 'pc_open_app',
    description:
      'Apre un’applicazione installata su Windows cercandola per nome o alias (es. Opera, Opera GX, Brave, Steam, Discord, Spotify, Bambu Studio, Blocco note, Esplora file)',
    category: 'desktop',
    agent: 'Desktop Agent',
    params: {
      id: {
        type: 'string',
        description: 'Nome o identificativo dell’applicazione installata (es. opera, steam, spotify)',
        required: true,
        minLength: 1,
        maxLength: 60
      }
    },
    async run(args) {
      if (!options.openApp) throw Error('Apertura applicazioni non disponibile in questo contesto.')
      const opened = await options.openApp(String(args.id || '').trim())
      if (!opened || opened.ok !== true || !opened.process || !opened.pid)
        throw Error('Apertura non verificata: nessuna finestra attiva dell’applicazione.')
      return { opened: args.id, process: opened.process, pid: opened.pid, windowVerified: true }
    }
  })

  // -------------------------------------------------------------------------
  // Controllo nativo desktop: mouse, tastiera Unicode, scorrimento e attesa.
  // Tutte le coordinate del modello sono calibrate (0-1000 → pixel fisici DPI).
  // -------------------------------------------------------------------------
  const input = options.input || new Win32Input()
  const displays = () => {
    const list = options.displays?.() || []
    if (!list.length) throw Error('Nessuno schermo disponibile per il controllo desktop.')
    return list
  }
  const point = (args: any) =>
    calibratePoint(
      {
        x: Number(args.x),
        y: Number(args.y),
        space: args.space || 'normalized',
        displayId: args.displayId,
        imageWidth: args.imageWidth,
        imageHeight: args.imageHeight
      },
      displays()
    )
  const optionalPoint = (args: any) =>
    args.x !== undefined && args.y !== undefined ? point(args) : undefined

  add({
    name: 'pc_move_mouse',
    description:
      'Muove il cursore con un movimento fluido e visibile verso coordinate (0-1000 sullo schermo, screenshot o pixel fisici) e verifica la posizione finale',
    category: 'desktop',
    agent: 'Computer Use Agent',
    timeoutMs: 15000,
    params: {
      x: { type: 'number', description: 'Coordinata X (0-1000 predefinita)', required: true },
      y: { type: 'number', description: 'Coordinata Y (0-1000 predefinita)', required: true },
      space: {
        type: 'string',
        description: 'Spazio coordinate: normalized (0-1000), screenshot o physical',
        enum: ['normalized', 'screenshot', 'physical']
      },
      displayId: { type: 'string', description: 'Schermo di destinazione (facoltativo)' },
      imageWidth: { type: 'number', description: 'Larghezza immagine per space=screenshot' },
      imageHeight: { type: 'number', description: 'Altezza immagine per space=screenshot' },
      steps: { type: 'number', description: 'Passi di interpolazione (6, circa 60 ms)', min: 6, max: 6 }
    },
    async run(args, ctx) {
      const p = point(args)
      const res = await input.move(p.x, p.y, { steps: args.steps }, ctx.signal)
      return {
        x: p.x,
        y: p.y,
        steps: 6,
        cursor: res.cursor,
        verified: !!res.cursor && res.cursor.x === p.x && res.cursor.y === p.y
      }
    }
  })

  const clickTool = (
    name: string,
    description: string,
    count: number,
    requirePoint: boolean
  ) =>
    add({
      name,
      description,
      category: 'desktop',
      agent: 'Computer Use Agent',
      timeoutMs: 15000,
      params: {
        x: { type: 'number', description: 'Coordinata X (0-1000 predefinita)', required: requirePoint },
        y: { type: 'number', description: 'Coordinata Y (0-1000 predefinita)', required: requirePoint },
        space: {
          type: 'string',
          description: 'Spazio coordinate: normalized (0-1000), screenshot o physical',
          enum: ['normalized', 'screenshot', 'physical']
        },
        displayId: { type: 'string', description: 'Schermo di destinazione (facoltativo)' },
        imageWidth: { type: 'number', description: 'Larghezza immagine per space=screenshot' },
        imageHeight: { type: 'number', description: 'Altezza immagine per space=screenshot' },
        button: { type: 'string', description: 'Pulsante: left, right o middle', enum: ['left', 'right', 'middle'] }
      },
      async run(args, ctx) {
        const p = optionalPoint(args)
        const res = await input.click(p?.x, p?.y, {
          button: args.button || 'left',
          count
        }, ctx.signal)
        return {
          ...(p ? { x: p.x, y: p.y } : {}),
          button: args.button || 'left',
          count,
          cursor: res.cursor,
          clicks: res.clicks || count,
          verified: res.cursor && (!p || (res.cursor.x === p.x && res.cursor.y === p.y)) ? null : false
        }
      }
    })

  clickTool(
    'pc_click',
    'Muove il mouse (se indicate le coordinate) e fa clic con il pulsante scelto, verificando il cursore',
    1,
    false
  )
  clickTool(
    'pc_double_click',
    'Muove il mouse e fa doppio clic alle coordinate indicate, verificando il cursore',
    2,
    true
  )

  add({
    name: 'pc_scroll',
    description: 'Scorre la rotella del mouse (notches positivi verso il basso, negativi verso l’alto)',
    category: 'desktop',
    agent: 'Computer Use Agent',
    timeoutMs: 15000,
    params: {
      notches: { type: 'number', description: 'Numero di scatti (-20..20)', required: true, min: -20, max: 20 },
      x: { type: 'number', description: 'Coordinata X facoltativa' },
      y: { type: 'number', description: 'Coordinata Y facoltativa' },
      space: {
        type: 'string',
        description: 'Spazio coordinate: normalized (0-1000), screenshot o physical',
        enum: ['normalized', 'screenshot', 'physical']
      },
      displayId: { type: 'string', description: 'Schermo di destinazione (facoltativo)' },
      imageWidth: { type: 'number', description: 'Larghezza immagine per space=screenshot' },
      imageHeight: { type: 'number', description: 'Altezza immagine per space=screenshot' }
    },
    async run(args, ctx) {
      const p = optionalPoint(args)
      const res = await input.scroll(Number(args.notches), p ? { x: p.x, y: p.y } : {}, ctx.signal)
      return { notches: res.notches ?? Number(args.notches), cursor: res.cursor, verified: res.cursor ? null : false }
    }
  })

  add({
    name: 'pc_type',
    description: 'Digita testo Unicode nella finestra attiva, verifica il focus e usa incolla Unicode con ripristino degli appunti per testi lunghi o accentati. Indica app=notepad.exe per aprire e focalizzare Blocco note prima di scrivere.',
    category: 'desktop',
    agent: 'Computer Use Agent',
    timeoutMs: 60000,
    params: {
      text: { type: 'string', description: 'Testo da digitare', required: true, maxLength: 2000 },
      app: { type: 'string', description: 'Applicazione Windows da aprire o focalizzare prima di digitare, ad esempio notepad.exe', maxLength: 260 }
    },
    async run(args, ctx) {
      const text = String(args.text ?? '')
      if (!text) throw Error('Testo mancante.')
      const app = args.app ? String(args.app).trim() : undefined
      if (app && !/^notepad\.exe$/i.test(app)) throw Error('Per l’apertura dal tool di digitazione è consentito solo notepad.exe.')
      const res = await input.typeText(text, ctx.signal, app)
      if (res.textVerified !== true) throw Error('Input inviato ma testo non verificabile nella finestra. Per verifica completa usa app=notepad.exe.')
      return { typed: text.length, sent: res.sent ?? text.length, method: res.method || 'sendinput-unicode', target: app || 'finestra attiva', cursor: res.cursor, verified: true }
    }
  })

  add({
    name: 'pc_hotkey',
    description: 'Invia una scorciatoia da tastiera (es. ctrl+l, ctrl+shift+n, alt+tab, enter) tramite SendInput',
    category: 'desktop',
    agent: 'Computer Use Agent',
    timeoutMs: 15000,
    params: {
      keys: { type: 'string', description: 'Scorciatoia con modificatori separati da +', required: true, minLength: 1, maxLength: 80 }
    },
    async run(args, ctx) {
      const parsed = parseHotkey(String(args.keys || ''))
      const res = await input.hotkey(parsed.normalized, ctx.signal)
      return { hotkey: parsed.normalized, cursor: res.cursor, verified: res.applied === true ? null : false }
    }
  })

  add({
    name: 'pc_wait',
    description: 'Attende un breve intervallo perché l’interfaccia si aggiorni dopo un’azione desktop',
    category: 'desktop',
    agent: 'Computer Use Agent',
    timeoutMs: 10000,
    params: { ms: { type: 'number', description: 'Millisecondi di attesa (100-5000)', min: 0, max: 5000 } },
    async run(args, ctx) {
      const ms = Math.max(100, Math.min(5000, Math.floor(Number(args.ms) || 700)))
      await new Promise<void>((resolve, reject) => {
        if (ctx.signal.aborted) return reject(Error('Operazione annullata.'))
        const timer = setTimeout(() => {
          ctx.signal.removeEventListener('abort', abort)
          resolve()
        }, ms)
        const abort = () => {
          clearTimeout(timer)
          reject(Error('Operazione annullata.'))
        }
        ctx.signal.addEventListener('abort', abort, { once: true })
      })
      return { waitedMs: ms }
    }
  })

  add({
    name: 'pc_terminal',
    description:
      'Esegue comandi reali in PowerShell (predefinito), Python o cmd, con spazi, virgolette e cartella di lavoro. Autonomia Totale evita le conferme. Restano i blocchi di sicurezza.',
    category: 'terminal',
    agent: 'Terminal Agent',
    params: {
      command: { type: 'string', description: 'Comando da eseguire', required: true },
      shell: {
        type: 'string',
        description: 'Interprete: powershell (predefinito), python o cmd',
        enum: ['powershell', 'python', 'cmd']
      },
      cwd: { type: 'string', description: 'Cartella di lavoro assoluta (facoltativa)', minLength: 3 },
      timeoutMs: { type: 'number', description: 'Timeout in millisecondi (1000-120000)' }
    },
    timeoutMs: 120000,
    async run(args, ctx) {
      const command = String(args.command || '').trim()
      if (!command) throw Error('Comando mancante.')
      const shell = String(args.shell || 'powershell').toLowerCase()
      if (!['powershell', 'python', 'cmd'].includes(shell)) throw Error('Interprete non supportato.')
      const timeout = Math.max(1000, Math.min(120000, Number(args.timeoutMs) || 20000))
      let cwd: string | undefined
      if (args.cwd) {
        cwd = localPath(String(args.cwd), ctx.autonomous)
        if (!(await fs.stat(cwd)).isDirectory()) throw Error('La cartella di lavoro non esiste.')
      }
      const utf8 = "[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; $OutputEncoding=[System.Text.Encoding]::UTF8; "
      let file = powershellExe()
      let argv = ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', utf8 + command]
      if (shell === 'python') {
        const configured = process.env.IRIS_PYTHON
        const preferred = 'C:\\Users\\User\\AppData\\Local\\Programs\\Python\\Python311\\python.exe'
        file = configured && fsSync.existsSync(configured) ? configured : fsSync.existsSync(preferred) ? preferred : 'python'
        argv = ['-X', 'utf8', '-c', command]
      } else if (shell === 'cmd') {
        file = process.env.ComSpec || 'cmd.exe'
        argv = ['/d', '/s', '/c', command]
      }
      const r = await runner(file, argv, { timeout, ...(cwd ? { cwd } : {}), signal: ctx.signal })
      return {
        verified: r.code === 0 && !r.timedOut && !r.stderr.trim() ? null : false,
        shell,
        ...(cwd ? { cwd } : {}),
        code: r.code,
        timedOut: !!r.timedOut,
        stdout: clip(r.stdout, 24000),
        stderr: clip(r.stderr, 6000)
      }
    }
  })

  add({
    name: 'pc_registry_search',
    description:
      'Cerca in sola lettura chiavi e valori del Registro Windows (HKLM, HKCU, HKCR, HKU). Nessuna modifica al Registro.',
    category: 'system',
    agent: 'PC Agent',
    risk: 'read',
    params: {
      query: { type: 'string', description: 'Testo da cercare in nomi di chiavi, valori e dati', required: true, minLength: 1, maxLength: 120 },
      root: { type: 'string', description: 'Radice: HKLM (predefinita), HKCU, HKCR o HKU', enum: ['HKLM', 'HKCU', 'HKCR', 'HKU'] },
      key: { type: 'string', description: 'Sottochiave facoltativa (es. SOFTWARE\\Valve\\Steam)', maxLength: 180 },
      maxResults: { type: 'number', description: 'Numero massimo di risultati (1-80)', min: 1, max: 80 }
    },
    timeoutMs: 20000,
    async run(args, ctx) {
      const query = String(args.query || '').trim()
      if (!query || query.length > 120 || /[\r\n\0]/.test(query)) throw Error('Ricerca Registro non valida.')
      const rootName = String(args.root || 'HKLM').toUpperCase()
      const rootKey: Record<string, string> = { HKLM: 'HKLM:', HKCU: 'HKCU:', HKCR: 'HKCR:', HKU: 'HKU:' }
      if (!rootKey[rootName]) throw Error('Radice del Registro non supportata.')
      const rawKey = args.key !== undefined ? String(args.key).trim().replace(/^\\+|\\+$/g, '') : ['HKLM', 'HKCU'].includes(rootName) ? 'SOFTWARE' : ''
      if (rawKey && (!/^[A-Za-z0-9 _.\-\\]{1,180}$/.test(rawKey) || rawKey.includes('..'))) throw Error('Sottochiave del Registro non valida.')
      const max = Math.min(80, Math.max(1, Math.floor(Number(args.maxResults) || 30)))
      const script = String.raw`
        [Console]::OutputEncoding = [Text.Encoding]::UTF8
        $ErrorActionPreference = 'SilentlyContinue'
        $script:q = $env:IRIS_REG_QUERY
        $script:left = [int]$env:IRIS_REG_MAX
        $script:out = New-Object System.Collections.ArrayList
        $base = $env:IRIS_REG_ROOT
        if ($env:IRIS_REG_KEY) { $base = $base.TrimEnd('\') + '\' + $env:IRIS_REG_KEY }
        function Walk([string]$path, [int]$depth) {
          if ($script:left -le 0 -or $depth -gt 7) { return }
          try { $k = Get-Item -LiteralPath $path } catch { return }
          if ($null -eq $k) { return }
          $name = $k.Name.Replace('HKEY_LOCAL_MACHINE','HKLM').Replace('HKEY_CURRENT_USER','HKCU').Replace('HKEY_CLASSES_ROOT','HKCR').Replace('HKEY_USERS','HKU')
          if ($k.PSChildName.IndexOf($script:q, [StringComparison]::OrdinalIgnoreCase) -ge 0) {
            [void]$script:out.Add([pscustomobject]@{ path = $name; value = ''; data = '' })
            $script:left--
            if ($script:left -le 0) { return }
          }
          try {
            $props = Get-ItemProperty -LiteralPath $path
            foreach ($prop in $props.PSObject.Properties) {
              if ($prop.Name -match '^PS') { continue }
              $data = [string]$prop.Value
              if ($prop.Name.IndexOf($script:q, [StringComparison]::OrdinalIgnoreCase) -ge 0 -or $data.IndexOf($script:q, [StringComparison]::OrdinalIgnoreCase) -ge 0) {
                [void]$script:out.Add([pscustomobject]@{ path = $name; value = $prop.Name; data = $data })
                $script:left--
                if ($script:left -le 0) { return }
              }
            }
          } catch {}
          foreach ($child in Get-ChildItem -LiteralPath $path) {
            Walk $child.PSPath ($depth + 1)
            if ($script:left -le 0) { return }
          }
        }
        Walk $base 0
        $script:out | ConvertTo-Json -Depth 4 -Compress`
      const r = await ps(script, 15000, ctx.signal, {
        IRIS_REG_ROOT: rootKey[rootName],
        IRIS_REG_KEY: rawKey,
        IRIS_REG_QUERY: query,
        IRIS_REG_MAX: String(max)
      })
      if (r.timedOut) return { root: rootName, key: rawKey, query, count: 0, results: [], limited: true, timedOut: true, verified: false }
      const parsed = parseJsonLoose(r.stdout)
      const results = (Array.isArray(parsed) ? parsed : parsed ? [parsed] : []).slice(0, max).map((item: any) => ({
        path: String(item?.path || ''),
        ...(item?.value ? { value: String(item.value) } : {}),
        ...(item?.data ? { data: String(item.data) } : {})
      }))
      return {
        root: rootName,
        key: rawKey,
        query,
        count: results.length,
        results,
        verified: r.code === 0 && !r.timedOut ? null : false,
        ...(r.code !== 0 && r.stderr.trim() ? { error: clip(r.stderr.trim(), 1000) } : {})
      }
    }
  })

  add({
    name: 'ocr_image',
    description: 'Riconosce il testo in un’immagine sul PC (Windows OCR locale)',
    category: 'vision',
    agent: 'Vision Agent',
    params: {
      path: { type: 'string', description: 'Percorso immagine', required: true },
      lang: { type: 'string', description: 'Lingua OCR (es. it-IT), facoltativa' }
    },
    async run(args) {
      const f = localPath(args.path)
      const ext = path.extname(f).toLowerCase()
      if (!['.png', '.jpg', '.jpeg', '.bmp', '.webp', '.tif', '.tiff'].includes(ext))
        throw Error('Formato immagine non supportato per OCR.')
      const st = await fs.stat(f)
      if (st.size > 16e6) throw Error('Immagine troppo grande (massimo 16 MB).')
      const res = await ocrImage(
        await fs.readFile(f),
        /^[a-z]{2}-[A-Z]{2}$/.test(String(args.lang || '')) ? args.lang : ''
      )
      return { path: f, text: res.text, ms: res.ms, engine: 'Windows.Media.Ocr' }
    }
  })

  add({
    name: 'ocr_screen',
    description: 'Acquisisce lo schermo corrente e ne riconosce il testo localmente (OCR)',
    category: 'vision',
    agent: 'Vision Agent',
    params: {},
    async run() {
      if (!options.captureScreen) throw Error('Acquisizione schermo non disponibile in questo contesto.')
      const image = await options.captureScreen()
      const res = await ocrImage(image)
      return { text: res.text, ms: res.ms, engine: 'Windows.Media.Ocr' }
    }
  })

  add({
    name: 'ui_type',
    description: 'Digita testo nella finestra attiva (richiede conferma)',
    category: 'desktop',
    agent: 'Desktop Agent',
    params: { text: { type: 'string', description: 'Testo da digitare', required: true } },
    async run(args, ctx) {
      const text = String(args.text || '').slice(0, 800)
      if (!text) throw Error('Testo mancante.')
      // SendKeys treats these characters as control codes: escape them.
      const escaped = text.replace(/[+^%~(){}\[\]]/g, (c) => '{' + c + '}')
      const b64 = Buffer.from(escaped, 'utf16le').toString('base64')
      const script = `Add-Type -AssemblyName System.Windows.Forms;$t=[Text.Encoding]::Unicode.GetString([Convert]::FromBase64String('${b64}'));[System.Windows.Forms.SendKeys]::SendWait($t)`
      const r = await ps(script, 12000, ctx.signal)
      if (r.code !== 0) throw Error('Invio tastiera non riuscito: ' + clip(r.stderr, 200))
      return { typed: text.length }
    }
  })

  add({
    name: 'ui_click',
    description: 'Muove il mouse e fa clic alle coordinate indicate (richiede conferma)',
    category: 'desktop',
    agent: 'Desktop Agent',
    params: {
      x: { type: 'number', description: 'Coordinata X', required: true },
      y: { type: 'number', description: 'Coordinata Y', required: true },
      button: { type: 'string', description: 'left o right' }
    },
    async run(args, ctx) {
      const x = Math.round(Number(args.x)),
        y = Math.round(Number(args.y))
      if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x > 20000 || y > 20000)
        throw Error('Coordinate non valide.')
      const right = args.button === 'right' ? 1 : 0
      const script = `Add-Type @"
using System; using System.Runtime.InteropServices;
public class IrisMouse { [DllImport("user32.dll")] public static extern bool SetCursorPos(int x,int y); [DllImport("user32.dll")] public static extern void mouse_event(uint f,uint dx,uint dy,uint d,UIntPtr e); }
"@;[void][IrisMouse]::SetCursorPos(${x},${y});Start-Sleep -Milliseconds 60; $down=${right ? '8' : '2'}; $up=${right ? '16' : '4'}; [IrisMouse]::mouse_event($down,0,0,0,[UIntPtr]::Zero);[IrisMouse]::mouse_event($up,0,0,0,[UIntPtr]::Zero)`
      const r = await ps(script, 10000, ctx.signal)
      if (r.code !== 0) throw Error('Clic non riuscito: ' + clip(r.stderr, 200))
      return { x, y, button: right ? 'right' : 'left' }
    }
  })
}
