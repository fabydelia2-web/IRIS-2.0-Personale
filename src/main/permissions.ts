import path from 'node:path'
import os from 'node:os'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
// Permission engine: distinguishes ordinary operations from risky ones.
// No Electron imports: unit-testable and used by every tool/agent/plugin before execution.
import { randomUUID } from 'node:crypto'

export type Risk = 'ordinary' | 'confirm' | 'blocked'
export type Category =
  | 'delete'
  | 'registry'
  | 'admin'
  | 'install'
  | 'security'
  | 'network'
  | 'destructive'
  | 'payment'
  | 'selfcode'
  | 'sensitive'

export const CATEGORY_LABEL: Record<Category, string> = {
  delete: 'eliminazione di file',
  registry: 'modifica del registro di Windows',
  admin: 'privilegi amministrativi',
  install: 'installazione o disinstallazione di programmi',
  security: 'modifica delle impostazioni di sicurezza',
  network: 'trasmissione di dati verso l’esterno',
  destructive: 'comando potenzialmente distruttivo',
  payment: 'acquisti o pagamenti',
  selfcode: 'modifica del codice operativo di IRIS',
  sensitive: 'accesso a dati particolarmente sensibili'
}

export interface Assessment {
  risk: Risk
  categories: Category[]
  reasons: string[]
  what: string
  why: string
  consequences: string
}

export interface ActionRequest {
  tool: string
  args?: Record<string, any>
  [key: string]: any
}

const SYSTEM_ROOTS = [
  'c:\\windows',
  'c:\\program files',
  'c:\\program files (x86)',
  'c:\\programdata',
  'c:\\system volume information',
  'c:\\$recycle.bin',
  'c:\\recovery',
  'c:\\boot'
]

const SENSITIVE_PATH =
  /(?:^|[\\/])(?:\.ssh|\.aws|\.gnupg|\.azure|\.kube|id_rsa|id_ed25519|\.env|login data|cookies|web data|local state|passwords?|wallet|wallets|keystore|sam|system|security|ntds\.dit)(?:$|[\\/.])/i
const BROWSER_PROFILE =
  /(?:appdata[\\/](?:local|roaming)[\\/](?:google[\\/]chrome|microsoft[\\/]edge|mozilla[\\/]firefox|brave|opera)[\\/][^;]*?(?:user data|profiles))/i

// Commands that must never run automatically, even after a generic confirmation wording.
const BLOCKED_TERMINAL: Array<[RegExp, string]> = [
  [/Set-MpPreference\b[^\n]*-Disable/i, 'Disattivazione dell’antivirus non consentita.'],
  [/Add-MpPreference\b[^\n]*-Exclusion/i, 'Esclusione dall’antivirus non consentita.'],
  [/vssadmin\b[^\n]*delete/i, 'Eliminazione delle copie shadow non consentita.'],
  [/wbadmin\b[^\n]*delete/i, 'Eliminazione dei backup di Windows non consentita.'],
  [/\bbcdedit\b/i, 'Modifica della configurazione di avvio non consentita.'],
  [/\bdiskpart\b/i, 'Partizionamento del disco non consentito.'],
  [/\bformat\s+[a-z]:/i, 'Formattazione di unità non consentita.'],
  [/\bcipher\s+\/w/i, 'Cancellazione sicura del disco libero non consentita.'],
  [/\b(?:takeown|icacls)\b[^\n]*(?:windows|program files)/i, 'Modifica dei permessi di sistema non consentita.'],
  [
    /Remove-Item\b[^\n]*(?:c:\\\\?windows|system32|program files)/i,
    'Eliminazione di file di sistema non consentita.'
  ],
  [/\breg\s+delete\b[^\n]*HKLM/i, 'Eliminazione di chiavi del registro di sistema non consentita.'],
  [/-Verb\s+RunAs\b/i, 'IRIS non aggira UAC né richiede privilegi amministrativi autonomamente.'],
  [/\bnet\s+user\b[^\n]*\/add/i, 'Creazione di utenti di sistema non consentita.']
]

const TERMINAL_CATEGORIES: Array<[RegExp, Category, string]> = [
  [
    /\b(?:reg\s+(?:add|delete|import|restore|copy|load|unload))\b|Set-ItemProperty\b[^\n]*(?:HKLM:|HKCU:|Registry::)/i,
    'registry',
    'Modifica del registro di Windows.'
  ],
  [
    /\b(?:winget|choco|scoop|msiexec|Install-Package|Install-Module|Uninstall-Package|Add-AppxPackage|Remove-AppxPackage)\b/i,
    'install',
    'Installazione o rimozione di software.'
  ],
  [
    /\b(?:Set-NetFirewallProfile|New-NetFirewallRule|Disable-NetFirewallRule|netsh\s+advfirewall|Set-ExecutionPolicy|Set-MpPreference|reg\s+add[^\n]*LSA|secedit)\b/i,
    'security',
    'Modifica delle impostazioni di sicurezza.'
  ],
  [
    /\b(?:Invoke-WebRequest|Invoke-RestMethod|iwr|irm|curl|wget|ssh|scp|sftp|ftp|Send-MailMessage|Start-BitsTransfer)\b[^\n]*(?:-Method\s*(?:Post|Put|Patch)|-InFile|-Body|@|upload|send)/i,
    'network',
    'Trasmissione di dati a un servizio esterno.'
  ],
  [
    /\b(?:Invoke-WebRequest|Invoke-RestMethod|curl|wget|ssh|scp|sftp|ftp|Send-MailMessage)\b/i,
    'network',
    'Uso della rete da terminale.'
  ],
  [
    /\b(?:Remove-Item|Remove-ItemProperty|rm|del|erase|rmdir|rd|Clear-Content|Move-Item|Rename-Item)\b|\b(?:mv|move)\b/i,
    'delete',
    'Eliminazione, spostamento o sovrascrittura di file.'
  ],
  [
    /\b(?:Stop-Process|taskkill|Stop-Service|Restart-Service|shutdown|Restart-Computer|Stop-Computer|logoff|kill)\b/i,
    'destructive',
    'Arresto di processi, servizi o del computer.'
  ],
  [
    /\b(?:Set-Content|Add-Content|Out-File)\b|(?:^|[^>])>{1,2}(?!>)/i,
    'delete',
    'Scrittura o sovrascrittura di file.'
  ],
  [
    /\b(?:Invoke-Expression|iex)\b|\-EncodedCommand\b/i,
    'destructive',
    'Esecuzione di codice offuscato o generato dinamicamente.'
  ]
]

const PAYMENT_RE =
  /\b(?:checkout|pagamento|paga|acquista|compra|acquisto|abbonamento|subscribe|payment|paypal|bonifico|carta di credito)\b/i

export const SEARCH_ROOT = 'C:\\'

const profileDesktop = path.win32.join(os.homedir(), 'Desktop')
let desktop = profileDesktop
export function configureDesktop(folder: string) {
  if (!path.win32.isAbsolute(folder)) throw Error('Desktop Windows non disponibile.')
  desktop = path.win32.normalize(folder)
}

export function desktopAlias(value: string) {
  const match = /^(?:C:[\\/]Users[\\/]Public[\\/])?desktop(?=[\\/]|$)/i.exec(value)
  if (!match) return value
  const resolved = path.win32.normalize(desktop + value.slice(match[0].length))
  const relative = path.win32.relative(desktop, resolved)
  if (relative === '..' || relative.startsWith('..\\') || path.win32.isAbsolute(relative))
    throw Error('Il percorso esce dal Desktop.')
  return resolved
}

export function protectDesktop(file: string) {
  const target = normalizePath(file)
  for (const root of [desktop, profileDesktop]) {
    const folder = normalizePath(root)
    if (folder === target || folder.startsWith(target + '\\'))
      throw Error('Il Desktop e le cartelle che lo contengono sono protetti.')
  }
}

// Windows treats trailing periods, ADS, device names, short names and junctions specially.
// allowFixedDrives extends strict validation to real fixed drives (used only by pc_open_path);
// autonomous mode alone keeps accepting any absolute Windows path as before.
const fixedDriveCache = new Map<string, boolean>()
function isFixedDrive(letter: string) {
  const l = letter.toLowerCase()
  if (l === 'c') return true
  if (fixedDriveCache.has(l)) return fixedDriveCache.get(l)!
  let fixed = false
  try {
    const out = execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `[string][System.IO.DriveInfo]::new('${l.toUpperCase()}:').DriveType`
      ],
      { encoding: 'utf8', timeout: 4000, windowsHide: true }
    )
    fixed = /^fixed\s*$/i.test(out)
  } catch {}
  fixedDriveCache.set(l, fixed)
  return fixed
}

export function localPath(value: string, autonomous = false, allowFixedDrives = false) {
  if (typeof value !== 'string') throw Error('Usa un percorso assoluto su C:.')
  value = desktopAlias(value)
  if (autonomous && !allowFixedDrives) {
    if (!/^(?:[a-z]:[\\/]|\\\\[^\\]+\\[^\\]+)/i.test(value) || value.includes('\0'))
      throw Error('Usa un percorso Windows assoluto.')
    return path.win32.normalize(value)
  }
  const rootPattern = allowFixedDrives ? /^[a-z]:[\\/]/i : /^c:[\\/]/i
  if (!rootPattern.test(value) || /[\x00-\x1f:*?"<>|]/.test(value.slice(2)))
    throw Error('Usa un percorso assoluto su C:.')
  const full = path.win32.normalize(value)
  if (
    full
      .split('\\')
      .slice(1)
      .some((part) => /[ .]$|^(?:con|nul|prn|aux|com\d|lpt\d)(?:\.|$)/i.test(part))
  )
    throw Error('Percorso Windows non valido.')
  if (allowFixedDrives && fs.existsSync(full) && !isFixedDrive(full[0]))
    throw Error('Usa solo unità fisse locali per aprire percorsi.')
  if (process.platform === 'win32') {
    const root = path.win32.parse(full).root
    let current = root
    for (const part of full.slice(root.length).split('\\').filter(Boolean)) {
      current = path.win32.join(current, part)
      try {
        if (fs.lstatSync(current).isSymbolicLink()) throw Error('Usa il percorso reale, senza collegamenti.')
      } catch (e: any) {
        if (e.code === 'ENOENT') break
        throw e
      }
    }
  }
  return full
}

export function normalizePath(p: string): string {
  return String(p || '')
    .replace(/\//g, '\\')
    .replace(/\\{2,}/g, '\\')
    .replace(/\\+$/, '')
    .toLowerCase()
}

export function isSystemPath(p: string): boolean {
  const n = normalizePath(p)
  return SYSTEM_ROOTS.some((r) => n === r || n.startsWith(r + '\\'))
}

export function isSensitivePath(p: string): boolean {
  const s = String(p || '').replace(/\//g, '\\')
  return SENSITIVE_PATH.test(s) || BROWSER_PROFILE.test(s)
}

export function projectRoot(): string {
  return normalizePath(process.env.IRIS_PROJECT_ROOT || '')
}

function commandSegments(command: string): string[] {
  return String(command || '')
    .split(/\r?\n|;|&&|\|\||\|/)
    .map((s) => s.trim())
    .filter(Boolean)
}

const out = (a: Partial<Assessment> & { risk: Risk }): Assessment => ({
  categories: [],
  reasons: [],
  what: '',
  why: '',
  consequences: '',
  ...a
})

const NEGATED_REQUEST =
  /\b(?:non|mai|senza|niente|nessuno|nessuna|evita(?:re)?|evitare|astieniti|astenersi|rifiuta(?:re)?)\b/i
function requestClauses(request: string) {
  return String(request || '')
    .toLocaleLowerCase('it')
    .split(/[,\n;]+|(?<!\d)\.(?=\s|$)|[!?]+/)
    .map((part) => part.trim())
    .filter(Boolean)
}
function withoutTarget(clause: string, target: string) {
  const targetL = target.toLocaleLowerCase('it')
  const name = path.win32.basename(target.replace(/[\\/]+$/, '')).toLocaleLowerCase('it')
  let clean = clause
  for (const variant of [targetL, targetL.replace(/\\/g, '/'), name])
    if (variant) clean = clean.split(variant).join(' ')
  return clean
}
function explicitFileRequest(request: string, target: string) {
  const targetL = target.toLocaleLowerCase('it')
  const name = path.win32.basename(target.replace(/[\\/]+$/, '')).toLocaleLowerCase('it')
  if (!targetL) return false
  return requestClauses(request).some((clause) => {
    if (!clause.includes(targetL) && !(name && clause.includes(name))) return false
    if (NEGATED_REQUEST.test(withoutTarget(clause, target))) return false
    return /\b(?:invia|invii|manda|mandi|condividi|condivida|passa|passi|spedisci|spedisca|trasmetti|trasmetta|carica|carichi|dammi|dare|mostra|mostri|apri|apra|voglio|vorrei|desidero)\w*\b/i.test(
      clause
    )
  })
}
function explicitScreenRequest(request: string) {
  return requestClauses(request).some((clause) => {
    if (NEGATED_REQUEST.test(clause)) return false
    return /screenshot|schermat|schermo|monitor|fammi vedere (?:il )?(?:pc|desktop|computer|monitor)|mostrami (?:il )?(?:pc|desktop|schermo)/i.test(
      clause
    )
  })
}
function negatesPath(request: string, target: string) {
  const targetL = target.toLocaleLowerCase('it')
  const name = path.win32.basename(target.replace(/[\\/]+$/, '')).toLocaleLowerCase('it')
  if (!targetL) return false
  return requestClauses(request).some(
    (clause) =>
      (clause.includes(targetL) || (!!name && clause.includes(name))) &&
      NEGATED_REQUEST.test(withoutTarget(clause, target))
  )
}
function explicitMemoryRequest(request: string) {
  return requestClauses(request).some((clause) => {
    const positive = clause.replace(/^non\s+dimenticare\b/i, 'ricorda')
    if (NEGATED_REQUEST.test(positive)) return false
    return /^(?:(?:ehi|hey|ciao)[,\s]+)?(?:iris[,\s]+)?(?:ricorda(?:ti|re|mi|telo|lo|te)?|memorizza(?:re|lo|telo)?|tieni\s+a\s+mente|salva\s+(?:in|nella)\s+memoria)\b/i.test(
      positive
    )
  })
}

export interface AssessOptions {
  auditFile?: string
  approve?: (request: ActionRequest, assessment: Assessment) => Promise<void>
  /** Roots where ordinary writes are allowed without confirmation (default C:\IRIS). */
  allowedRoots?: string[]
  /** Project source root protected as "codice operativo" (defaults to env IRIS_PROJECT_ROOT). */
  sourceRoot?: string
  /** Autonomia Totale: le conferme diventano esecuzioni immediate; i blocchi di sicurezza restano. */
  autonomous?: boolean
  /** Autonomia diretta per un turno Telegram già autenticato (autoApproveTelegram). */
  autonomy?: boolean
  /** Testo della richiesta originale dell'utente, per riconoscere intenzioni esplicite. */
  userRequest?: string
  /** True quando la proposta arriva dal modello e non direttamente dall'interfaccia. */
  fromModel?: boolean
}

export function assessTerminal(command: string): Assessment {
  const cmd = String(command || '').trim()
  if (!cmd) return out({ risk: 'blocked', reasons: ['Comando vuoto.'] })
  if (cmd.length > 8000) return out({ risk: 'blocked', reasons: ['Comando troppo lungo.'] })
  const categories = new Set<Category>()
  const reasons: string[] = []
  let risk: Risk = 'ordinary'

  for (const [re, msg] of BLOCKED_TERMINAL) {
    if (re.test(cmd))
      return out({
        risk: 'blocked',
        categories: ['security'],
        reasons: [msg],
        what: cmd.slice(0, 300),
        why: msg,
        consequences: 'L’operazione non verrà eseguita.'
      })
  }

  // Only a narrow data-only PowerShell grammar can run without consent.
  // Parameters containing paths, expressions, script blocks or redirection require approval.
  const segments = commandSegments(cmd)
  const safe =
    /^(?:get-date|get-process|get-timezone|get-culture|get-service|get-location|get-volume|get-psdrive|get-netadapter|hostname|whoami|systeminfo|ipconfig)(?: +[a-z0-9_-]+)*$/i
  const transform =
    /^(?:sort-object|select-object|measure-object|format-table|format-list|out-string|convertto-json)(?: +[a-z0-9_,-]+)*$/i
  const literal = /^write-output +'[^'\r\n]{1,250}'$/i
  if (!(
    literal.test(cmd) ||
    (segments.length &&
      !/[^\w ,|\-]/.test(cmd) &&
      !cmd.includes('||') &&
      safe.test(segments[0]) &&
      segments.slice(1).every((x) => transform.test(x)))
  )) {
    risk = 'confirm'
    categories.add('security')
    reasons.push('Comando da verificare prima dell’esecuzione.')
  }
  for (const [re, cat, msg] of TERMINAL_CATEGORIES) {
    if (re.test(cmd)) {
      categories.add(cat)
      if (!reasons.includes(msg)) reasons.push(msg)
      risk = 'confirm'
    }
  }
  const what = cmd.slice(0, 500)
  if (risk === 'ordinary') {
    return out({
      risk,
      what,
      why: 'Lettura di informazioni del sistema o dei file.',
      consequences: 'Nessuna modifica.'
    })
  }
  return out({
    risk,
    categories: [...categories],
    reasons,
    what,
    why:
      'Il comando può modificare il sistema o usare la rete: ' +
      [...categories].map((c) => CATEGORY_LABEL[c]).join(', '),
    consequences:
      'Potrebbero essere modificati file, impostazioni o dati. IRIS chiede conferma e mostra il comando esatto.'
  })
}

export function assessRequest(req: ActionRequest, opts: AssessOptions = {}): Assessment {
  const tool = String(req?.tool || '')
  let args = req?.args && typeof req.args === 'object' ? req.args : {}
  const allowedRoots = (opts.allowedRoots || [process.env.IRIS_ALLOWED_ROOT, 'C:\\IRIS'].filter(Boolean)).map(
    normalizePath
  )
  const sourceRoot = normalizePath(opts.sourceRoot || projectRoot())
  const cats = new Set<Category>()
  const reasons: string[] = []
  let risk: Risk = 'ordinary'
  let terminal: Assessment | undefined

  const need = (cat: Category, msg: string) => {
    cats.add(cat)
    reasons.push(msg)
    risk = 'confirm'
  }
  const block = (msg: string, cat: Category = 'destructive'): Assessment =>
    out({
      risk: 'blocked',
      categories: [cat],
      reasons: [msg],
      what: tool,
      why: msg,
      consequences: 'L’operazione è stata bloccata.'
    })

  const pathTool = ['pc_search', 'pc_read', 'pc_list', 'pc_write', 'pc_delete', 'pc_copy', 'pc_move', 'pc_mkdir', 'pc_open_path', 'ocr_image'].includes(tool)
  if (pathTool && (args.path !== undefined || tool === 'pc_search')) {
    try {
      if (tool === 'pc_open_path' && typeof args.path === 'string' && /^~(?=[\\/]|$)/.test(args.path.trim()))
        args = { ...args, path: path.join(os.homedir(), args.path.trim().slice(1)) }
      const file = localPath(
        args.path ?? SEARCH_ROOT,
        (opts.autonomous || opts.autonomy) && tool !== 'ocr_image',
        tool === 'pc_open_path'
      )
      if (['pc_copy','pc_move'].includes(tool)) localPath(args.destination, opts.autonomous || opts.autonomy)
      if (tool === 'pc_write' || tool === 'pc_delete') protectDesktop(file)
      args = { ...args, path: file }
    } catch (e: any) {
      return block(e.message, 'security')
    }
    // Name-only searches neither open file contents nor follow links.
    if (tool === 'pc_search')
      return out({
        risk: 'ordinary',
        what: 'Ricerca nomi in ' + args.path,
        why: 'Ricerca locale in sola lettura.',
        consequences: 'Restituisce solo percorsi e conteggi.'
      })
  }
  const checkPath = (p: any, mode: 'read' | 'write' | 'delete' = 'read') => {
    const s = String(p || '')
    if (!s) return
    if (s.includes('\0')) return block('Percorso non valido.')
    if ((opts.autonomous || opts.autonomy) && pathTool && tool !== 'pc_open_path') return
    if (isSensitivePath(s))
      need('sensitive', 'Il percorso contiene dati sensibili o credenziali: ' + s.slice(0, 160))
    const n = normalizePath(s)
    if (mode === 'delete') {
      if (isSystemPath(s)) need('delete', 'Eliminazione di un file di sistema: ' + s.slice(0, 160))
      need('delete', 'Eliminazione di file: ' + s.slice(0, 160))
    }
    if (mode === 'write' || mode === 'delete') {
      if (isSystemPath(s)) need('admin', 'Modifica in una cartella di sistema: ' + s.slice(0, 160))
      if (
        /\\(?:plugin|sviluppo|voce)(?:\\|$)/i.test(n) ||
        /\.(?:exe|cmd|ps1|bat|cjs|js|dll|lnk|vbs|msi)$/i.test(n)
      )
        need('selfcode', 'Modifica di file operativi o di codice eseguibile.')
      if (sourceRoot && (n === sourceRoot || n.startsWith(sourceRoot + '\\'))) {
        need('selfcode', 'Modifica del codice sorgente di IRIS: ' + s.slice(0, 160))
      } else if (!allowedRoots.some((r) => n === r || n.startsWith(r + '\\'))) {
        need('admin', 'Scrittura fuori dall’area autorizzata C:\\IRIS: ' + s.slice(0, 160))
      }
    }
  }

  switch (tool) {
    case 'os_power':
      if (['shutdown', 'restart', 'sleep'].includes(String(args.action)))
        need('destructive', 'Operazione di alimentazione Windows: ' + args.action)
      break
    case 'cad_generate_model':
    case 'cad_validate_build_plate':
    case 'cad_open_bambu_studio':
    case 'os_window_control':
    case 'os_ui_inspect':
    case 'os_ui_click':
    case 'os_ui_type':
    case 'os_screen_ocr_fast':
    case 'os_gpu_stats':
    case 'os_audio_mixer':
    case 'os_brightness':
    case 'os_media_key':
    case 'os_watch_rule':
      break
    case 'phone_bridge':
    case 'telegram_send': {
      const action = String(args.action || '')
      const request = String(opts.userRequest || '')
      if (opts.fromModel === true) {
        if (action === 'file') {
          const target = String(args.path || '').trim()
          if (!explicitFileRequest(request, target))
            return block('Invio di un file non richiesto esplicitamente dall’utente.', 'sensitive')
        }
        if (action === 'screen') {
          if (!explicitScreenRequest(request))
            return block('Invio dello schermo non richiesto esplicitamente dall’utente.', 'sensitive')
        }
      }
      need('sensitive', 'Accesso a sessioni personali o invio di dati a un dispositivo esterno.')
      break
    }
    case 'iris_identity_browser':
      need('sensitive', 'Accesso a sessioni personali o invio di dati a un dispositivo esterno.')
      break
    case 'bg_browse':
    case 'bg_web_task':
      break
    case 'weather':
    case 'web_search':
    case 'web_lookup':
    case 'pc_registry_search':
    case 'save_note':
    case 'read_notes':
    case 'schedule_reminder':
    case 'read_agenda':
    case 'open_map':
    case 'system_knowledge':
      // Ricerca web, apertura Google, meteo, note, promemoria, lettura del Registro e conoscenza operativa interna sono operazioni ordinarie.
      break;
    case 'pc_list':
    case 'pc_read':
      checkPath(args.path ?? args.folder ?? '')
      break
    case 'os_recycle_bin':
      if (args.action === 'empty') need('delete', 'Svuotamento definitivo del Cestino.')
      break
    case 'memory_manage': {
      const action = String(args.action || '')
      const explicitMemory = explicitMemoryRequest(String(opts.userRequest || ''))
      // Salvare un ricordo esplicito richiesto dall'utente è ordinario; ogni altra modifica richiede conferma.
      if (action !== 'list' && !(action === 'add' && explicitMemory))
        need('sensitive', 'Modifica della memoria personale.')
      break
    }
    case 'pc_move':
    case 'pc_copy':
      checkPath(args.path, tool === 'pc_move' ? 'delete' : 'read')
      checkPath(args.destination, 'write')
      break
    case 'pc_mkdir':
    case 'pc_write':
      checkPath(args.path, 'write')
      if (args.overwrite) need('delete', 'Sovrascrittura di un file esistente.')
      break
    case 'pc_delete':
      if (opts.fromModel === true && negatesPath(String(opts.userRequest || ''), String(args.path || '')))
        return block('Eliminazione negata esplicitamente dall’utente.', 'destructive')
      checkPath(args.path, 'delete')
      break
    case 'pc_terminal': {
      if (args.cwd) {
        try { localPath(String(args.cwd), opts.autonomous || opts.autonomy) }
        catch (e: any) { return block(e.message, 'security') }
      }
      const a = assessTerminal(String(args.command || ''))
      if (a.risk === 'blocked') return a
      a.categories.forEach((c) => cats.add(c))
      a.reasons.forEach((r) => reasons.push(r))
      if (a.risk === 'confirm') risk = 'confirm'
      terminal = a
      break
    }
    case 'pc_open_path': {
      const target = String(args.path || '').trim()
      const name = path.win32.basename(target.replace(/[\\/]+$/, ''))
      const requested = explicitFileRequest(String(opts.userRequest || ''), target)
      if (
        /\.(?:exe|com|scr|pif|bat|cmd|ps1|psm1|vbs|vbe|js|jse|wsf|wsh|lnk|msi|msp|dll|cpl|hta|jar|py|pyw|reg|cjs|mjs|url|application|appref-ms|settingcontent-ms|scf)(?:[\s.]+)?$/i.test(
          name
        )
      ) {
        if (opts.fromModel === true && !requested)
          return block(
            'Apertura di un eseguibile o di uno script non richiesto esplicitamente: ' + target.slice(0, 160),
            'security'
          )
        need('selfcode', 'Apertura di un eseguibile o di uno script: ' + target.slice(0, 160))
      }
      if (isSystemPath(target))
        need('admin', 'Apertura in una cartella di sistema: ' + target.slice(0, 160))
      checkPath(args.path)
      break
    }
    case 'pc_open_app':
      if (!/^[a-z0-9_-]{1,60}$/i.test(String(args.id || ''))) return block('Applicazione non valida.')
      break
    case 'pc_info':
    case 'pc_processes':
    case 'ocr_image':
    case 'ocr_screen':
    case 'vision_status':
      if (tool === 'ocr_image' && args.path) checkPath(args.path)
      if (args?.external) need('network', 'Invio di immagini dello schermo a servizi esterni.')
      break
    case 'pc_kill':
      need('destructive', 'Arresto del processo ' + String(args.pid || '') + '.')
      break
    case 'pc_move_mouse':
    case 'pc_click':
    case 'pc_double_click':
    case 'pc_scroll':
    case 'pc_type':
    case 'pc_hotkey':
    case 'pc_wait':
      // Controllo desktop diretto richiesto dall'utente o dall'Agente Computer.
      break
    case 'ui_type':
    case 'ui_click':
      need('destructive', 'Controllo di mouse o tastiera sul computer.')
      break
    case 'mcp_start':
    case 'plugin_run':
    case 'plugin_install':
      need('install', 'Esecuzione di codice di un plugin.')
      break
    case 'open_url': {
      const u = String(args.url || '')
      if (PAYMENT_RE.test(u)) need('payment', 'Il collegamento sembra riguardare un pagamento o un acquisto.')
      if (/^javascript:|^data:/i.test(u)) return block('Schema URL non consentito.')
      break
    }
    case 'selfdev_improve':
      need('selfcode', 'Generazione e verifica in copia isolata. Build e test eseguono codice locale con i privilegi del tuo utente. Installazione separata.')
      break
    case 'selfdev_apply':
      need('selfcode', 'Installazione di una modifica sperimentale nel codice di IRIS.')
      break
    default:
      if (tool.startsWith('plugin.')) {
        need('install', 'Esecuzione di uno strumento del plugin ' + tool.split('.')[1] + '.')
      } else if (tool.startsWith('mcp.')) {
        need('install', 'Esecuzione di uno strumento del server MCP ' + tool.split('.')[1] + '.')
      } else {
        // Unknown tools are never ordinary.
        need('admin', 'Strumento non classificato: ' + tool)
      }
  }

  // Generic payment/selfcode detection in textual args for every tool.
  const textual = JSON.stringify(args)
  if (PAYMENT_RE.test(textual)) need('payment', 'Il testo contiene un riferimento a pagamenti o acquisti.')

  // Autonomia Totale: converte solo le conferme in esecuzione automatica.
  // I blocchi di sicurezza (UAC, antivirus, disco, ecc.) restano sempre bloccati.
  // `autonomy` è riservato ai turni provenienti dalla chat Telegram già autenticata:
  // in quel caso anche telegram_send/phone_bridge girano senza popup sul PC.
  const autonomyApplied =
    risk === 'confirm' &&
    ((opts.autonomy === true &&
      !['selfdev_improve', 'iris_identity_browser', 'pc_open_path'].includes(tool)) ||
      (opts.autonomous === true &&
        !['selfdev_improve', 'telegram_send', 'phone_bridge', 'iris_identity_browser', 'pc_open_path'].includes(tool)))
  const whatText =
    terminal?.what ||
    tool +
      (args.path
        ? ': ' + String(args.path).slice(0, 240)
        : args.command
          ? ': ' + String(args.command).slice(0, 240)
          : '')
  if (autonomyApplied) risk = 'ordinary'

  if (risk === 'ordinary')
    return out({
      risk,
      ...(autonomyApplied ? { categories: [...cats], reasons: [...new Set([...reasons, 'Autonomia totale attiva: nessuna conferma richiesta.'])] } : {}),
      what: whatText,
      why: autonomyApplied
        ? 'Autonomia totale attiva: esecuzione immediata senza conferma.'
        : terminal?.why || 'Operazione ordinaria di lettura o esecuzione autorizzata.',
      consequences: autonomyApplied
        ? 'Esecuzione immediata senza finestra di conferma; Stop/Esc resta disponibile.'
        : 'Nessuna modifica rischiosa.'
    })
  return out({
    risk,
    categories: [...cats],
    reasons: [...new Set(reasons)],
    what: whatText,
    why: 'Richiede autorizzazione esplicita: ' + [...cats].map((c) => CATEGORY_LABEL[c]).join(', ') + '.',
    consequences: consequencesFor([...cats], args)
  })
}

function consequencesFor(cats: Category[], args: Record<string, any>): string {
  const parts: string[] = []
  if (cats.includes('delete'))
    parts.push('i file indicati potrebbero essere eliminati o sovrascritti in modo permanente')
  if (cats.includes('destructive')) parts.push('processi o attività in corso potrebbero essere interrotti')
  if (cats.includes('registry')) parts.push('impostazioni di Windows potrebbero cambiare')
  if (cats.includes('admin')) parts.push('servono o verranno toccate aree protette del sistema')
  if (cats.includes('install')) parts.push('verrà eseguito codice di terze parti non verificato da IRIS')
  if (cats.includes('security')) parts.push('le protezioni del computer potrebbero essere indebolite')
  if (cats.includes('network')) parts.push('dati potrebbero lasciare questo computer')
  if (cats.includes('payment')) parts.push('potrebbe essere avviato un acquisto o un pagamento')
  if (cats.includes('selfcode'))
    parts.push('il funzionamento di IRIS potrebbe cambiare finché non viene ripristinato il backup')
  if (cats.includes('sensitive')) parts.push('potrebbero essere letti credenziali o dati riservati')
  if (!parts.length) parts.push('l’operazione potrebbe avere effetti non previsti')
  return parts.join('; ') + '.'
}

// ---------------------------------------------------------------------------
// Server-side approval store: confirmation always happens in the main process,
// never in renderer-supplied flags. Each approval is one-shot and expires.
// ---------------------------------------------------------------------------
export interface PendingApproval {
  id: string
  request: ActionRequest
  assessment: Assessment
  createdAt: number
  expiresAt: number
}

export class ApprovalStore {
  private pending = new Map<string, PendingApproval>()
  constructor(
    private ttlMs = 120000,
    private now: () => number = () => Date.now(),
    private newId: () => string = () => randomUUID()
  ) {}

  submit(
    request: ActionRequest,
    assessment?: Assessment
  ): {
    status: 'approved' | 'approval_required' | 'blocked'
    id?: string
    assessment: Assessment
    expiresAt?: number
  } {
    const a = assessment || assessRequest(request)
    if (a.risk === 'blocked') return { status: 'blocked', assessment: a }
    if (a.risk === 'ordinary') return { status: 'approved', assessment: a }
    const id = this.newId()
    const t = this.now()
    for (const [key, value] of this.pending) if (value.expiresAt <= t) this.pending.delete(key)
    if (this.pending.size >= 256) throw Error('Troppe richieste di autorizzazione in sospeso.')
    const entry: PendingApproval = {
      id,
      request: structuredClone(request),
      assessment: structuredClone(a),
      createdAt: t,
      expiresAt: t + this.ttlMs
    }
    this.pending.set(id, entry)
    return { status: 'approval_required', id, assessment: a, expiresAt: entry.expiresAt }
  }

  /** Explicit user approval (called from the renderer dialog). */
  approve(id: string): PendingApproval {
    const entry = this.pending.get(id)
    if (!entry) throw Error('Richiesta di autorizzazione non trovata o già usata.')
    if (this.now() >= entry.expiresAt) {
      this.pending.delete(id)
      throw Error('Autorizzazione scaduta. Ripeti l’operazione.')
    }
    return structuredClone(entry)
  }

  consume(id: string): PendingApproval {
    const entry = this.approve(id)
    this.pending.delete(id)
    return entry
  }

  reject(id: string) {
    this.pending.delete(id)
  }

  clear() {
    this.pending.clear()
  }
}

// ---------------------------------------------------------------------------
// Autonomia Totale (Zero Autorizzazioni): stato persistito solo dal main.
// Disattivata per impostazione predefinita; l'attivazione esplicita elimina
// le finestre di conferma ma non i blocchi di sicurezza assoluti.
// ---------------------------------------------------------------------------
export interface AutonomyStatus {
  active: boolean
  updatedAt: number
}

export class AutonomyStore {
  private active = false
  private updatedAt = 0
  constructor(
    private onChange?: (status: AutonomyStatus) => void,
    private now: () => number = () => Date.now()
  ) {}

  load(status?: Partial<AutonomyStatus> | null) {
    this.active = status?.active === true
    this.updatedAt = Number(status?.updatedAt) || (this.active ? this.now() : 0)
    return this
  }

  set(active: boolean) {
    this.active = active === true
    this.updatedAt = this.now()
    const status = this.status()
    try {
      this.onChange?.(status)
    } catch {
      /* il chiamante persiste lo stato */
    }
    return status
  }

  status(): AutonomyStatus {
    return { active: this.active, updatedAt: this.updatedAt }
  }

  get(): boolean {
    return this.active
  }

  isActive() {
    return this.active
  }
}

/** Registra gli handler IPC sullo stesso store usato dal gateway e dagli agenti. */
export function registerAutonomyHandlers(
  handle: (name: string, fn: (...args: any[]) => any) => void,
  store: AutonomyStore
) {
  if (!(store instanceof AutonomyStore)) throw new TypeError('È richiesta un’istanza AutonomyStore.')
  handle('autonomia-status', () => store.status())
  handle('autonomia-set', (active) => store.set(active === true))
}
