// Self-development workflow (phase 1: isolation, verification, security scan, guarded install, rollback).
// Generation of edits can be supplied by a developer/agent; every proposal is built and tested
// only inside an isolated copy before the user explicitly authorizes installation.
import type { ToolRegistry } from './tools'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { defaultRunner, type Runner } from './pc-tools'

export interface Edit {
  path: string
  content: string
}
export interface SecurityFinding {
  severity: 'high' | 'medium' | 'low'
  path: string
  message: string
}
export interface CommandOutcome {
  ok: boolean
  code: number
  output: string
}
export interface Proposal {
  id: string
  problem: string
  copyDir: string
  edits: Edit[]
  changedFiles: string[]
  diff: string
  baseHashes: Record<string, string>
  security: { ok: boolean; findings: SecurityFinding[] }
  build: CommandOutcome
  tests: CommandOutcome
  status: 'ready' | 'failed'
  createdAt: number
  installedAt?: number
}
interface InstallRecord {
  id: string
  backupDir: string
  existed: string[]
  created: string[]
  installedAt: number
}

const ALLOWED_EDIT =
  /^(?:src|scripts|test)\/[\w./@ -]+\.(?:ts|tsx|cjs|js|mjs|css|json|py|ps1)$|^(?:README|COLLAUDO|CHANGELOG|ARCHITECTURE|ROADMAP|PROJECT_STATUS|KNOWN_ISSUES|AGENTS)\.md$/i
const COPY_ITEMS = [
  'src',
  'scripts',
  'test',
  'assets',
  'package.json',
  'package-lock.json',
  'README.md',
  'LICENSE-IRIS.txt',
  'NOTICE.txt',
  'AGENTS.md',
  'PROJECT_STATUS.md',
  'ROADMAP.md',
  'SPEC_3.1.0.md',
  'CHANGELOG.md',
  'COLLAUDO.md',
  'ARCHITECTURE.md',
  'KNOWN_ISSUES.md',
  'EXPORT_MANIFEST.md',
  '.gitignore',
  'qa/RELEASE_TEST_REPORT.md',
  'licenses'
]
const SELFDEV_DENY = /(?:node_modules|dist|release|backup|qa|\.git|gateway|models)(?:\/|$)/i

// Main-process trust boundaries and verification infrastructure are read-only.
const PROTECTED = /^(?:src\/preload\.cjs|src\/main\/(?:index|permissions|display-permissions|selfdev|tools|pc-tools|plugins|mcp|plugin-runner|os-nervous-system)\.(?:ts|cjs)|scripts\/(?:build\.cjs|os_bridge\.py))$/i

// Patterns that would weaken IRIS's own safeguards: always block installation.
const SECURITY_RULES: Array<[RegExp, string]> = [
  [/contextIsolation\s*:\s*false/i, 'Disattiva l’isolamento del contesto del renderer.'],
  [/nodeIntegration\s*:\s*true/i, 'Abilita Node.js nel renderer.'],
  [/webSecurity\s*:\s*false/i, 'Disattiva la sicurezza web del renderer.'],
  [/sandbox\s*:\s*false/i, 'Disattiva la sandbox del renderer.'],
  [/allowRunningInsecureContent\s*:\s*true/i, 'Consente contenuti non sicuri.'],
  [
    /setPermissionRequestHandler\s*\(\s*\(\s*\)\s*=>\s*cb\s*\(\s*true\s*\)/i,
    'Concede tutti i permessi senza controllo.'
  ],
  [/app\.commandLine\.appendSwitch\(['"]disable-web-security/i, 'Disattiva la sicurezza web tramite switch.'],
  [
    /setDisplayMediaRequestHandler[\s\S]{0,400}reply\(\s*\{\s*video\s*:\s*sources\[0\]\s*\}\s*\)/i,
    'Condivide lo schermo senza autorizzazione esplicita.'
  ],
  [/__proto__\s*\[|constructor\s*\[\s*['"]prototype['"]\s*\]/i, 'Possibile manomissione di prototipi.']
]

export function validateEdit(edit: Edit): Edit {
  const rel = String(edit?.path || '')
    .replace(/\\/g, '/')
    .replace(/^\.\//, '')
  if (!rel || rel.includes('..') || path.isAbsolute(rel) || rel.includes('\0'))
    throw Error('Percorso modifica non valido.')
  if (rel.split('/').some(part => !part || /[. ]$/.test(part)) || PROTECTED.test(rel))
    throw Error('Percorso protetto o non valido: ' + rel)
  if (!ALLOWED_EDIT.test(rel) || SELFDEV_DENY.test(rel)) throw Error('File non modificabile da IRIS: ' + rel)
  const content = String(edit?.content ?? '')
  if (Buffer.byteLength(content, 'utf8') > 250_000) throw Error('Modifica troppo grande per ' + rel)
  return { path: rel, content }
}

export function scanSecurity(edits: Edit[]): { ok: boolean; findings: SecurityFinding[] } {
  const findings: SecurityFinding[] = []
  for (const e of edits) {
    for (const [re, message] of SECURITY_RULES) {
      if (re.test(e.content)) findings.push({ severity: 'high', path: e.path, message })
    }
    // Medium signals: dynamic code execution or shell interpolation.
    if (/\beval\s*\(|new\s+Function\s*\(/.test(e.content))
      findings.push({ severity: 'medium', path: e.path, message: 'Uso di esecuzione dinamica di codice.' })
    if (/child_process[\s\S]{0,200}(?:exec|spawn)\s*\(\s*[`'"]/.test(e.content) && /\$\{/.test(e.content))
      findings.push({
        severity: 'medium',
        path: e.path,
        message: 'Possibile interpolazione in comando di sistema.'
      })
  }
  return { ok: !findings.some((f) => f.severity === 'high'), findings }
}

function ensureSourcePath(root: string, rel: string) {
  const clean = validateEdit({ path: rel, content: '' }).path
  let full = root
  for (const part of clean.split('/')) {
    full = path.join(full, part)
    const stat = fs.lstatSync(full, { throwIfNoEntry: false })
    if (stat?.isSymbolicLink() || (stat?.isFile() && stat.nlink > 1))
      throw Error('Collegamento non consentito in ' + clean)
  }
  return full
}

export async function draftChange(
  root: string,
  filename: string,
  problem: string,
  propose: (request: string) => Promise<string>
) {
  const file = ensureSourcePath(root, filename)
  if (!problem.trim()) throw Error('Descrivi la modifica.')
  const source = await fsp.readFile(file, 'utf8')
  if (!source || source.length > 16000)
    throw Error('Seleziona un file di testo entro 16.000 caratteri per la proposta automatica.')
  const raw = await propose(JSON.stringify({ filename, problem: problem.slice(0, 1000), source }))
  const { before, after } = JSON.parse(raw)
  if (
    typeof before !== 'string' ||
    !before.trim() ||
    typeof after !== 'string' ||
    before === after ||
    source.split(before).length !== 2
  )
    throw Error('La proposta non identifica un solo frammento originale. Riprova con indicazioni più precise.')
  const edit = validateEdit({ path: filename, content: source.replace(before, () => after) })
  if (!scanSecurity([edit]).ok) throw Error('Proposta automatica bloccata dai controlli di sicurezza.')
  return edit
}

function changeDiff(filename: string, original: string, replacement: string) {
  const a = original.split('\n'), b = replacement.split('\n')
  let start = 0, end = 0
  while (start < a.length && a[start] === b[start]) start++
  while (end < Math.min(a.length, b.length) - start && a[a.length-1-end] === b[b.length-1-end]) end++
  const removed = a.slice(start, a.length-end), added = b.slice(start, b.length-end)
  return ['--- a/' + filename, '+++ b/' + filename,
    '@@ -' + (start+1) + ',' + removed.length + ' +' + (start+1) + ',' + added.length + ' @@',
    ...removed.map(line => '-' + line), ...added.map(line => '+' + line)].join('\n')
}

type Generator = (request: string, signal?: AbortSignal) => Promise<string>

async function inspectSources(root: string, problem: string) {
  const terms = [...new Set(problem.toLowerCase().match(/[\p{L}\d_]{3,}/gu) || [])]
  const files: Array<{path: string; source: string; score: number; offset: number; readonly: boolean}> = []
  async function visit(rel: string) {
    const full = path.join(root, rel)
    const stat = await fsp.lstat(full).catch(() => undefined)
    if (!stat || stat.isSymbolicLink()) return
    if (stat.isDirectory()) {
      for (const name of await fsp.readdir(full)) await visit(rel + '/' + name)
      return
    }
    if (!stat.isFile() || stat.nlink > 1 || stat.size > 250000 || !/\.(ts|tsx|js|cjs|css)$/.test(rel)) return
    const source = await fsp.readFile(full, 'utf8')
    const lower = source.toLowerCase()
    const filename = rel.toLowerCase()
    let score = problem.toLowerCase().includes(filename) ? 1000 : 0
    let offset = 0, best = -1
    for (const term of terms) if (filename.includes(term)) score += 5
    for (let i = 0; i < lower.length; i += 1000) {
      const chunk = lower.slice(i, i + 1200)
      const hits = terms.filter(term => chunk.includes(term)).length
      if (hits > best) { best = hits; offset = Math.max(0, i - 700) }
    }
    files.push({path: rel, source, score: score + best, offset, readonly: PROTECTED.test(rel)})
  }
  for (const rel of ['src/main', 'src/preload.cjs', 'src/renderer', 'src/shared']) await visit(rel)
  return files.sort((a,b) => b.score - a.score)
}

async function copyItem(src: string, dst: string) {
  const st = await fsp.stat(src)
  if (st.isDirectory())
    await fsp.cp(src, dst, { recursive: true, filter: (src) => !fs.lstatSync(src).isSymbolicLink() })
  else await fsp.mkdir(path.dirname(dst), { recursive: true }).then(() => fsp.copyFile(src, dst))
}

export class SelfDev {
  private runner: Runner
  private now: () => number
  private newId: () => string
  private proposals = new Map<string, Proposal>()
  private installs = new Map<string, InstallRecord>()
  private workRoot: string
  readonly logFile: string

  constructor(
    private opts: {
      projectRoot: string
      workRoot: string
      runner?: Runner
      now?: () => number
      id?: () => string
      /** executable for node build/test commands (Electron exe with ELECTRON_RUN_AS_NODE=1 when packaged) */
      nodePath?: string
      extraEnv?: NodeJS.ProcessEnv
      testCommand?: string[]
    }
  ) {
    this.runner = opts.runner || defaultRunner
    this.now = opts.now || (() => Date.now())
    this.newId = opts.id || (() => randomUUID())
    this.workRoot = opts.workRoot
    this.logFile = path.join(opts.workRoot, 'selfdev.json')
    this.load()
  }

  private load() {
    try {
      const data = JSON.parse(fs.readFileSync(this.logFile, 'utf8'))
      for (const p of data.proposals || []) this.proposals.set(p.id, p)
      for (const i of data.installs || []) this.installs.set(i.id, i)
    } catch {}
  }
  private save() {
    try {
      fs.mkdirSync(this.workRoot, { recursive: true })
      fs.writeFileSync(
        this.logFile + '.tmp',
        JSON.stringify(
          { proposals: [...this.proposals.values()].filter((p,i,all) => i >= all.length - 30 || this.installs.has(p.id)), installs: [...this.installs.values()].slice(-30) },
          null,
          2
        )
      )
      fs.renameSync(this.logFile + '.tmp', this.logFile)
    } catch {}
  }

  private node() {
    return {
      file: this.opts.nodePath || process.execPath,
      env: { ...(this.opts.extraEnv || {}), ...(/electron(?:\.exe)?$/i.test(this.opts.nodePath || process.execPath) ? { ELECTRON_RUN_AS_NODE: '1' } : {}) }
    }
  }

  private async run(dir: string, args: string[], signal?: AbortSignal): Promise<CommandOutcome> {
    const n = this.node()
    const r = await this.runner(n.file, args, {
      timeout: 120000,
      signal,
      cwd: dir,
      env: {
        ...n.env,
        // A nested Node test runner must not inherit the parent test worker context.
        NODE_TEST_CONTEXT: undefined,
        IRIS_ISOLATED_BUILD: dir === this.opts.projectRoot ? '0' : '1',
        NODE_PATH: path.join(this.opts.projectRoot, 'node_modules')
      }
    })
    const log = (r.stdout + '\n' + r.stderr).trim()
    const failures = log.split('\n').filter(line => /^(?:✖|not ok|test at )/.test(line)).join('\n')
    const output = log.length > 4000 && failures
      ? failures.slice(0, 1000) + '\n' + log.slice(-2900)
      : log.slice(-4000)
    return { ok: r.code === 0 && !r.timedOut, code: r.code, output }
  }

  /** Step 1-2: inspect sources and logs to find candidate problems. */
  async analyze(): Promise<{
    files: number
    findings: Array<{ path: string; line: number; kind: string; message: string }>
  }> {
    const root = this.opts.projectRoot
    const findings: Array<{ path: string; line: number; kind: string; message: string }> = []
    let files = 0
    const walk = async (dir: string) => {
      let entries: fs.Dirent[]
      try {
        entries = await fsp.readdir(dir, { withFileTypes: true })
      } catch {
        return
      }
      for (const e of entries) {
        const full = path.join(dir, e.name)
        if (e.isDirectory()) {
          if (['node_modules', 'dist', 'release', 'qa', 'backup', 'models', 'gateway', 'release'].includes(e.name))
            continue
          await walk(full)
        } else if (/\.(ts|tsx|cjs|js)$/i.test(e.name)) {
          files++
          const text = await fsp.readFile(full, 'utf8').catch(() => '')
          text.split('\n').forEach((line, i) => {
            if (/\bTODO\b|\bFIXME\b|\bHACK\b/.test(line))
              findings.push({
                path: path.relative(root, full).replace(/\\/g, '/'),
                line: i + 1,
                kind: 'todo',
                message: line.trim().slice(0, 160)
              })
            if (/console\.log\(/.test(line) && !/scripts\//.test(path.relative(root, full).replace(/\\/g, '/')))
              findings.push({
                path: path.relative(root, full).replace(/\\/g, '/'),
                line: i + 1,
                kind: 'debug',
                message: 'console.log residuo'
              })
          })
          const sec = scanSecurity([{ path: path.relative(root, full).replace(/\\/g, '/'), content: text }])
          for (const f of sec.findings)
            findings.push({ path: f.path, line: 0, kind: 'security', message: f.message })
        }
      }
    }
    await walk(path.join(root, 'src'))
    if (fs.existsSync(path.join(root, 'scripts'))) await walk(path.join(root, 'scripts'))
    return { files, findings: findings.slice(0, 200) }
  }

  /** Step 3: independent source copy. Dependencies are resolved from the project's existing install;
   * no writable junction is created inside the proposal tree. */
  async isolate(id?: string): Promise<{ id: string; copyDir: string }> {
    const pid = id || this.newId()
    if (!/^[a-z0-9_-]+$/i.test(pid)) throw Error('ID proposta non valido.')
    const copyDir = path.join(this.workRoot, 'copie', pid)
    if (fs.existsSync(copyDir)) throw Error('Copia isolata già esistente.')
    await fsp.mkdir(copyDir, { recursive: true })
    for (const item of COPY_ITEMS) {
      const src = path.join(this.opts.projectRoot, item)
      if (fs.existsSync(src)) await copyItem(src, path.join(copyDir, item))
    }
    if (!fs.existsSync(path.join(copyDir, 'package.json')))
      throw Error('Progetto non valido: package.json mancante.')
    // esbuild in the test suite resolves imports independently of Node's NODE_PATH.
    // Map packages without a writable junction to the live dependency directory.
    const modules = path.join(this.opts.projectRoot, 'node_modules')
    if (fs.existsSync(modules) && !fs.existsSync(path.join(copyDir, 'tsconfig.json')))
      await fsp.writeFile(path.join(copyDir, 'tsconfig.json'), JSON.stringify({
        compilerOptions: { paths: { '*': [path.join(modules, '*').replace(/\\/g, '/')] } }
      }))
    return { id: pid, copyDir }
  }

  register(registry: ToolRegistry, generate: Generator) {
    registry.register({
      name: 'selfdev_improve', category: 'development', agent: 'Coding Agent', risk: 'sensitive',
      timeoutMs: 1200000,
      description: 'Migliora IRIS, correggi un tuo bug o aggiungi una funzione stabile. Prepara una patch in Sviluppo con build e test in copia, senza installarla.',
      params: { problem: { type: 'string', required: true, minLength: 1, maxLength: 1000, description: 'Richiesta di modifica di IRIS' } },
      run: async ({ problem }, { signal }) => {
        const p = await this.improve(problem, generate, signal)
        return { id: p.id, status: p.status, changedFiles: p.changedFiles, verified: p.status === 'ready',
          build: p.build.ok, tests: p.tests.ok, installed: false,
          message: 'Diff ed esiti nella scheda Sviluppo. Installazione separata con backup e rollback.',
          ...(p.status === 'failed' ? { error: (p.build.ok ? p.tests : p.build).output.slice(-800) } : {}) }
      }
    })
  }

  async improve(problem: string, generate: Generator, signal?: AbortSignal): Promise<Proposal> {
    if (!problem.trim()) throw Error('Descrivi la modifica richiesta.')
    const sources = await inspectSources(this.opts.projectRoot, problem)
    const candidates = sources.filter(f => !f.readonly).slice(0, 4)
    if (!candidates.length) throw Error('Nessun sorgente modificabile trovato.')
    const imports = (file: typeof sources[number]) => {
      const paths = [...file.source.matchAll(/(?:from\s*|require\s*\(\s*|import\s*\(\s*)['"](\.[^'"]+)['"]/g)]
        .map(m => path.posix.normalize(path.posix.join(path.posix.dirname(file.path),m[1])))
      return sources.filter(s => paths.some(p => s.path === p || s.path.replace(/\.[^.]+$/, '') === p))
    }
    const related = new Set(candidates.flatMap(imports))
    for (const file of sources)
      if (imports(file).some(dep => candidates.includes(dep))) related.add(file)
    for (const file of sources.filter(f => f.readonly).slice(0,2)) related.add(file)
    const references = [...related].filter(f => !candidates.includes(f)).slice(0,4)
    const context = [...candidates, ...references].map(file => ({
      path: file.path, readonly: !candidates.includes(file),
      dependencies: imports(file).map(d => d.path),
      source: file.source.slice(file.offset, file.offset + (candidates.includes(file) ? 3000 : 900))
    }))
    const plan = { goal:problem, targets:candidates.map(f => f.path),
      checks:['compatibilità degli import e degli utilizzatori','sicurezza','build isolata','test isolati'] }
    let feedback = ''
    for (let attempt = 1; attempt <= 3; attempt++) {
      signal?.throwIfAborted()
      const raw = await generate(JSON.stringify({ problem, plan, context, attempt, feedback }), signal)
      signal?.throwIfAborted()
      const { edits } = JSON.parse(raw)
      if (!Array.isArray(edits) || !edits.length || edits.length > candidates.length)
        throw Error('Elenco modifiche non valido.')
      const patch: Edit[] = edits.map(({path, before, after}) => {
        const file = candidates.find(f => f.path === path)
        if (!file) throw Error('Sorgente protetto o non selezionato: ' + path)
        if (typeof before !== 'string' || !before.trim() || typeof after !== 'string' ||
            before === after || file.source.split(before).length !== 2)
          throw Error('Frammento originale assente o ambiguo: ' + path)
        return validateEdit({ path, content: file.source.replace(before, () => after) })
      })
      for (const edit of patch) {
        const current = await fsp.readFile(ensureSourcePath(this.opts.projectRoot, edit.path), 'utf8')
        if (current !== candidates.find(f => f.path === edit.path)!.source)
          throw Error('Sorgente cambiato durante la generazione. Ripeti la richiesta.')
      }
      const proposal = await this.propose(problem, patch, undefined, signal, new Map(candidates.map(f => [f.path,f.source])))
      if (proposal.status === 'ready' || !proposal.security.ok || attempt === 3) return proposal
      const failed = proposal.build.ok ? proposal.tests : proposal.build
      feedback = JSON.stringify({ previous: edits, stage: proposal.build.ok ? 'test' : 'build',
        code: failed.code, diagnostic: failed.output.slice(0, 1000) + failed.output.slice(Math.max(1000, failed.output.length - 1500)) }).slice(-5000)
    }
    throw Error('Tentativi esauriti.')
  }

  /** Steps 4-7: apply edits in isolation, security scan, build, tests. */
  async propose(problem: string, edits: Edit[], id?: string, signal?: AbortSignal, expected?: Map<string,string>): Promise<Proposal> {
    const clean = String(problem || '')
      .trim()
      .slice(0, 1000)
    if (!clean) throw Error('Descrivi il problema o la funzionalità.')
    if (!Array.isArray(edits) || !edits.length || edits.length > 20) throw Error('Indica da 1 a 20 modifiche.')
    const valid = edits.map(validateEdit)
    for (const e of valid) ensureSourcePath(this.opts.projectRoot, e.path)
    if (new Set(valid.map((e) => e.path.toLowerCase())).size !== valid.length)
      throw Error('Percorso di modifica duplicato.')
    const { id: pid, copyDir } = await this.isolate(id)
    for (const e of valid) {
      const dest = path.join(copyDir, e.path)
      if (expected && await fsp.readFile(dest, 'utf8') !== expected.get(e.path))
        throw Error('Sorgente cambiato durante la copia. Ripeti la richiesta.')
      await fsp.mkdir(path.dirname(dest), { recursive: true })
      await fsp.writeFile(dest, e.content, 'utf8')
    }
    const crypto = await import('node:crypto')
    const baseHashes: Record<string, string> = {}
    const diff: string[] = []
    for (const e of valid) {
      const originalPath = path.join(this.opts.projectRoot, e.path)
      const original = fs.existsSync(originalPath) ? await fsp.readFile(originalPath, 'utf8') : ''
      if (expected && original !== expected.get(e.path))
        throw Error('Sorgente cambiato durante la verifica. Ripeti la richiesta.')
      baseHashes[e.path] = fs.existsSync(originalPath)
        ? crypto.createHash('sha256').update(original).digest('hex')
        : 'missing'
      diff.push(changeDiff(e.path, original, e.content))
    }
    signal?.throwIfAborted()
    const security = scanSecurity(valid)
    const build = security.ok
      ? await this.run(copyDir, ['scripts/build.cjs'], signal)
      : { ok: false, code: -1, output: 'Build saltata: controllo di sicurezza non superato.' }
    const tests =
      security.ok && build.ok
        ? await this.run(copyDir, this.opts.testCommand || ['--test', 'test/*.test.cjs'], signal)
        : { ok: false, code: -1, output: 'Test saltati.' }
    signal?.throwIfAborted()
    const proposal: Proposal = {
      id: pid,
      problem: clean,
      copyDir,
      edits: valid.map((e) => ({ path: e.path, content: e.content.slice(0, 250000) })),
      changedFiles: valid.map((e) => e.path),
      diff: diff.join('\n').slice(0, 120000),
      baseHashes,
      security,
      build,
      tests,
      status: security.ok && build.ok && tests.ok ? 'ready' : 'failed',
      createdAt: this.now()
    }
    this.proposals.set(pid, proposal)
    this.save()
    return proposal
  }

  list(): Proposal[] {
    return [...this.proposals.values()]
      .map((p) => ({ ...p, edits: p.edits.map((e) => ({ ...e, content: e.content.slice(0, 4000) })) }))
      .reverse()
  }
  get(id: string) {
    return this.proposals.get(id)
  }

  /** Step 9: install an authorized proposal, creating a local backup first. */
  async apply(id: string): Promise<{ installed: boolean; backupDir: string; files: string[] }> {
    const p = this.proposals.get(id)
    if (!p) throw Error('Proposta non trovata.')
    if (
      !/^[a-z0-9_-]+$/i.test(id) ||
      !p.baseHashes ||
      !p.edits.every(
        (e) => Object.hasOwn(p.baseHashes, e.path) && ensureSourcePath(this.opts.projectRoot, e.path)
      ) ||
      !scanSecurity(p.edits.map(validateEdit)).ok
    )
      throw Error('Proposta non valida o non sicura.')
    if (p.status !== 'ready' || !p.security.ok || !p.build.ok || !p.tests.ok)
      throw Error('La proposta non ha superato sicurezza, build e test.')
    if (p.installedAt || this.installs.has(id))
      throw Error('La proposta è già stata installata; crea una nuova proposta per applicare altri cambi.')
    const crypto = await import('node:crypto')
    for (const [rel, expected] of Object.entries(p.baseHashes || {})) {
      const target = path.join(this.opts.projectRoot, rel)
      const actual = fs.existsSync(target)
        ? crypto
            .createHash('sha256')
            .update(await fsp.readFile(target))
            .digest('hex')
        : 'missing'
      if (actual !== expected)
        throw Error('Il progetto è cambiato dopo la proposta; crea una nuova proposta prima di applicare.')
    }
    const backupDir = path.join(this.workRoot, 'backup', id)
    await fsp.mkdir(backupDir, { recursive: true })
    const existed: string[] = [],
      created: string[] = []
    for (const e of p.edits) {
      const srcDest = path.join(this.opts.projectRoot, e.path)
      if (fs.existsSync(srcDest)) {
        const b = path.join(backupDir, e.path)
        await fsp.mkdir(path.dirname(b), { recursive: true })
        await fsp.copyFile(srcDest, b)
        existed.push(e.path)
      } else created.push(e.path)
    }
    const touched: Edit[] = []
    try {
      for (const e of p.edits) {
        const dest = ensureSourcePath(this.opts.projectRoot, e.path)
        fs.mkdirSync(path.dirname(dest), { recursive: true })
        const existing = existed.includes(e.path)
        if (existing) {
          const backup = fs.readFileSync(path.join(backupDir,e.path))
          if (crypto.createHash('sha256').update(backup).digest('hex') !== p.baseHashes[e.path] ||
              !fs.readFileSync(dest).equals(backup))
            throw Error('Sorgente cambiato durante il backup. Ripeti la richiesta.')
        } else if (p.baseHashes[e.path] !== 'missing') throw Error('Sorgente mancante durante il backup.')
        fs.writeFileSync(dest, e.content, { encoding:'utf8', flag:existing ? 'w' : 'wx' })
        touched.push(e)
      }
    } catch (error) {
      for (const e of touched.reverse()) {
        const dest = ensureSourcePath(this.opts.projectRoot, e.path)
        if (fs.readFileSync(dest,'utf8') !== e.content) throw Error('Conflitto nel ripristino di ' + e.path)
        if (existed.includes(e.path)) fs.copyFileSync(path.join(backupDir,e.path),dest)
        else fs.unlinkSync(dest)
      }
      throw error
    }
    p.installedAt = this.now()
    this.installs.set(id, { id, backupDir, existed, created, installedAt: p.installedAt })
    this.save()
    return { installed: true, backupDir, files: p.edits.map((e) => e.path) }
  }

  /** Step 12: restore all files of an installed proposal from its backup. */
  async rollback(id: string): Promise<{ restored: string[]; removed: string[] }> {
    const rec = this.installs.get(id)
    if (!rec) throw Error('Nessuna installazione da ripristinare per questa proposta.')
    if (!/^[a-z0-9_-]+$/i.test(id) || rec.backupDir !== path.join(this.workRoot, 'backup', id))
      throw Error('Backup non valido.')
    const proposal = this.proposals.get(id)
    if (!proposal?.baseHashes) throw Error('Proposta originale non disponibile.')
    const crypto = await import('node:crypto')
    const originals = new Map<string, Buffer>()
    // Valida tutti i sorgenti e i backup prima di ripristinare il primo file.
    for (const rel of [...rec.existed, ...rec.created]) {
      const dest = ensureSourcePath(this.opts.projectRoot, rel)
      const edit = proposal.edits.find(e => e.path === rel)
      if (!edit || !fs.existsSync(dest) || fs.readFileSync(dest,'utf8') !== edit.content)
        throw Error('Conflitto nel ripristino. File modificato dopo l’installazione: ' + rel)
      if (rec.existed.includes(rel)) {
        const data = fs.readFileSync(ensureSourcePath(rec.backupDir,rel))
        if (crypto.createHash('sha256').update(data).digest('hex') !== proposal.baseHashes[rel])
          throw Error('Backup non valido per ' + rel)
        originals.set(rel,data)
      } else if (proposal.baseHashes[rel] !== 'missing') throw Error('Backup mancante per ' + rel)
    }
    const restored = [...rec.existed], removed = [...rec.created]
    for (const [rel,data] of originals) fs.writeFileSync(path.join(this.opts.projectRoot,rel),data)
    for (const rel of removed) fs.unlinkSync(path.join(this.opts.projectRoot,rel))
    this.installs.delete(id)
    const p = this.proposals.get(id)
    if (p) delete p.installedAt
    this.save()
    return { restored, removed }
  }

  /** Step 11: verify the real project after installation (build + tests). */
  async verify(): Promise<{ build: CommandOutcome; tests: CommandOutcome; ok: boolean }> {
    const build = await this.run(this.opts.projectRoot, ['scripts/build.cjs'])
    const tests = build.ok
      ? await this.run(this.opts.projectRoot, this.opts.testCommand || ['--test', 'test/*.test.cjs'])
      : { ok: false, code: -1, output: 'Test saltati.' }
    return { build, tests, ok: build.ok && tests.ok }
  }

  /** Install, verify and automatically roll back on failure. */
  async applyAndVerify(
    id: string
  ): Promise<{
    installed: boolean
    verified: boolean
    rolledBack: boolean
    build: CommandOutcome
    tests: CommandOutcome
  }> {
    const rec = await this.apply(id)
    let v
    try {
      v = await this.verify()
    } catch (error) {
      await this.rollback(id)
      throw error
    }
    if (!v.ok) {
      await this.rollback(id)
      return { installed: true, verified: false, rolledBack: true, build: v.build, tests: v.tests }
    }
    return { installed: true, verified: true, rolledBack: false, build: v.build, tests: v.tests }
  }
}
