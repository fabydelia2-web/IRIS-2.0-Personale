import { recycleAction, desktopToolsFor } from './os-nervous-system'
import fs from 'node:fs'
import path from 'node:path'
import { DEFAULT_CITY } from './weather'
// Central registry and backend-only permission gateway for every callable tool.
import {
  ApprovalStore,
  localPath,
  assessRequest,
  type ActionRequest,
  type Assessment,
  type AssessOptions
} from './permissions'

export type JsonSchema = {
  type: 'object' | 'array' | 'string' | 'number' | 'integer' | 'boolean' | 'null'
  description?: string
  properties?: Record<string, JsonSchema>
  required?: string[]
  additionalProperties?: boolean
  items?: JsonSchema
  enum?: unknown[]
  minimum?: number
  maximum?: number
  minLength?: number
  maxLength?: number
}
export interface ToolParam {
  type: 'string' | 'number' | 'boolean' | 'object'
  description: string
  required?: boolean
  min?: number
  max?: number
  minLength?: number
  maxLength?: number
  enum?: unknown[]
}
export interface ToolDef {
  name: string
  description: string
  category: string
  agent: string
  params: Record<string, ToolParam>
  run(args: any, ctx: { userText?: string; fromModel?: boolean; autonomous?: boolean; autonomy?: boolean; now: number; signal: AbortSignal }): Promise<any>
  timeoutMs?: number
  risk?: 'read' | 'write' | 'sensitive'
  preview?: (args: any) => unknown
}
export interface ToolSummary {
  name: string
  description: string
  category: string
  agent: string
  params: Record<string, ToolParam>
  schema: JsonSchema
  source: 'builtin' | 'plugin' | 'mcp'
  timeoutMs: number
  risk: 'read' | 'write' | 'sensitive'
}
export interface OperationRecord {
  id: string
  tool: string
  source?: string
  status: string
  startedAt: number
  finishedAt: number
  durationMs: number
  dryRun: boolean
  risk?: string
  error?: string
}
export interface GatewayOutcome {
  status: 'ok' | 'approval_required' | 'blocked' | 'error' | 'cancelled' | 'timeout' | 'dry_run'
  result?: any
  preview?: unknown
  error?: string
  approvalId?: string
  runId?: string
  expiresAt?: number
  assessment: Assessment
}

function schemaFor(def: Pick<ToolDef, 'params'>): JsonSchema {
  const properties: Record<string, JsonSchema> = {}
  const required: string[] = []
  for (const [key, p] of Object.entries(def.params)) {
    properties[key] = {
      type: p.type,
      description: p.description,
      ...(p.min !== undefined ? { minimum: p.min } : {}),
      ...(p.max !== undefined ? { maximum: p.max } : {}),
      ...(p.minLength !== undefined ? { minLength: p.minLength } : {}),
      ...(p.maxLength !== undefined ? { maxLength: p.maxLength } : {}),
      ...(p.enum ? { enum: p.enum } : {})
    }
    if (p.required) required.push(key)
  }
  return { type: 'object', properties, required, additionalProperties: false }
}

export const physicalInput = new Set(['pc_move_mouse','pc_click','pc_double_click','pc_scroll','pc_type','pc_hotkey','ui_click','ui_type'])
export const explicitInput = (text: string) =>
  !/\b(?:background|in secondo piano|dietro le quinte|invisibile|senza|non usare)\b/i.test(text) &&
  /\b(?:usa (?:il |la )?(?:mouse|tastiera|cursore)|muovi (?:il )?(?:mouse|cursore)|controlla (?:il )?(?:pc|computer|desktop)|modalità computer|premi (?:il tasto|ctrl|alt|invio))\b/i.test(text)

export class ToolRegistry {
  private tools = new Map<string, ToolDef & { source: 'builtin' | 'plugin' | 'mcp' }>()
  register(def: ToolDef, source: 'builtin' | 'plugin' | 'mcp' = 'builtin') {
    if (!/^[a-z][a-z0-9_.-]{1,60}$/i.test(def.name)) throw Error('Nome strumento non valido: ' + def.name)
    if (this.tools.has(def.name)) throw Error('Strumento già registrato: ' + def.name)
    this.tools.set(def.name, { ...def, source })
  }
  unregister(name: string, source?: string) {
    const t = this.tools.get(name)
    return !!t && (!source || t.source === source) && this.tools.delete(name)
  }
  get(name: string) {
    return this.tools.get(name)
  }
  has(name: string) {
    return this.tools.has(name)
  }
  list(): ToolSummary[] {
    return [...this.tools.values()].map(({ run, preview, ...d }) => ({
      ...d,
      schema: schemaFor(d),
      timeoutMs: d.timeoutMs || 15000,
      risk: d.risk || (d.category === 'file' || d.category === 'system' ? 'write' : 'read')
    }))
  }
}

// Un'unica acquisizione per sorgente e destinazione. Nessuna attesa circolare.
// Un timeout del chiamante non libera il file finché l'operazione reale è in corso.
type FileSession = { epoch:number; owner:number }
type FileAccess = { path:string; write:boolean; version:string }
let epoch = 0, owner = 0
const activeFiles = new Set<FileAccess[]>()
const revisions: Array<{epoch:number; owner:number; path:string}> = []
export const fileSession = ():FileSession => ({epoch,owner:++owner})
function accessFor(tool:string, args:any, autonomous:boolean):FileAccess[] {
  if (!['pc_read','pc_list','pc_write','pc_copy','pc_move','pc_mkdir','pc_delete'].includes(tool)) return []
  function entry(name:string,write:boolean) {
    const file = localPath(name,autonomous)
    const stat = fs.lstatSync(file,{bigint:true,throwIfNoEntry:false})
    if (write && stat && (stat.isSymbolicLink() || (stat.isFile() && stat.nlink > 1n)))
      throw Error('Scrittura su collegamento ambiguo non consentita.')
    // Anche in autonomia, una junction non deve creare una seconda chiave per lo stesso file.
    let canonical = file
    if (autonomous) {
      let parent = file
      for (;;) {
        try {
          canonical = path.join(fs.realpathSync.native(parent),path.relative(parent,file))
          break
        } catch (e:any) {
          if (e.code !== 'ENOENT' || parent === path.dirname(parent)) throw e
          parent = path.dirname(parent)
        }
      }
    }
    return {path:canonical.toLowerCase().replace(/\\+$/,''),write,
      version:stat ? [stat.dev,stat.ino,stat.size,stat.mtimeNs,stat.ctimeNs].join(':') : 'missing'}
  }
  const paths = [entry(args.path,!['pc_read','pc_list','pc_copy'].includes(tool))]
  if (tool === 'pc_copy' || tool === 'pc_move') paths.push(entry(args.destination,true))
  return paths
}
const overlaps = (a:string,b:string) => a === b || a.startsWith(b+'\\') || b.startsWith(a+'\\')
async function coordinated<T>(paths:FileAccess[], session:FileSession, execute:()=>Promise<T>) {
  if (!paths.length) return execute()
  for (const file of paths) {
    for (const other of activeFiles)
      if (other.some(f => (file.write || f.write) && overlaps(f.path,file.path)))
        throw Error('Conflitto: file già in uso da un’altra attività. Rileggi prima di riprovare.')
    if (file.write && (session.epoch < epoch - revisions.length ||
        revisions.some(r => r.epoch > session.epoch && r.owner !== session.owner && overlaps(file.path,r.path))))
      throw Error('Conflitto: file modificato da un’altra attività. Ripianifica sul contenuto corrente.')
  }
  activeFiles.add(paths)
  try { return await execute() }
  finally {
    activeFiles.delete(paths)
    for (const f of paths) if (f.write) {
      revisions.push({epoch:++epoch,owner:session.owner,path:f.path})
      if (revisions.length > 512) revisions.shift()
    }
  }
}

function normalizePlace(value: unknown): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

export class ToolGateway {
  readonly approvals: ApprovalStore
  private operations: OperationRecord[] = []
  private active = new Map<string, AbortController>()
  private sequence = 0
  constructor(
    readonly registry: ToolRegistry,
    private approveOpts: AssessOptions = {},
    private now: () => number = () => Date.now(),
    private autonomy: () => boolean = () => false,
    private diagnostic?: (error: Error) => void
  ) {
    this.approvals = new ApprovalStore(120000, now)
    if (approveOpts.auditFile && fs.existsSync(approveOpts.auditFile)) {
      try {
        const rows = JSON.parse(fs.readFileSync(approveOpts.auditFile, 'utf8'))
        if (Array.isArray(rows)) this.operations = rows.slice(-500)
      } catch {
        console.warn('Registro operazioni non leggibile.')
      }
    }
  }

  private validate(def: ToolDef, args: any) {
    if (!args || typeof args !== 'object' || Array.isArray(args))
      throw Error('Gli argomenti devono essere un oggetto JSON.')
    const allowed = new Set(Object.keys(def.params))
    for (const k of Object.keys(args)) if (!allowed.has(k)) throw Error('Parametro non previsto: ' + k)
    for (const [k, p] of Object.entries(def.params)) {
      const v = args[k]
      if (p.required && (v === undefined || v === null || (typeof v === 'string' && !v.trim())))
        throw Error('Parametro mancante: ' + k)
      if (v === undefined) continue
      if (v === null) throw Error('Parametro non valido: ' + k)
      if (def.name === 'os_window_control' && k === 'monitor' && Number.isInteger(v) && v >= 1 && v <= 32) continue
      const ok =
        p.type === 'string'
          ? typeof v === 'string'
          : p.type === 'number'
            ? typeof v === 'number' && Number.isFinite(v)
            : p.type === 'boolean'
              ? typeof v === 'boolean'
              : typeof v === 'object' && !Array.isArray(v)
      if (!ok) throw Error('Parametro non valido: ' + k)
      if (
        typeof v === 'string' &&
        ((p.minLength !== undefined && v.length < p.minLength) ||
          (p.maxLength !== undefined && v.length > p.maxLength))
      )
        throw Error('Lunghezza non valida per: ' + k)
      if (typeof v === 'number' && ((p.min !== undefined && v < p.min) || (p.max !== undefined && v > p.max)))
        throw Error('Valore fuori limite per: ' + k)
      if (p.enum && !p.enum.some((x) => x === v)) throw Error('Valore non consentito per: ' + k)
    }
  }
  private validateOutput(result: any) {
    if (result === undefined) throw Error('Il tool non ha restituito un risultato JSON.')
    let encoded: string
    try {
      encoded = JSON.stringify(result)
    } catch {
      throw Error('Risultato non serializzabile in JSON.')
    }
    if (encoded === undefined || encoded.length > 1_000_000) throw Error('Risultato non valido o troppo grande.')
    return result
  }
  private log(
    tool: string,
    status: string,
    startedAt: number,
    dryRun: boolean,
    assessment?: Assessment,
    error?: string
  ) {
    const def = this.registry.get(tool)
    this.operations.push({
      id: `op-${startedAt}-${++this.sequence}`,
      tool,
      source: def?.source,
      status,
      startedAt,
      finishedAt: this.now(),
      durationMs: Math.max(0, this.now() - startedAt),
      dryRun,
      risk: assessment?.risk,
      ...(error ? { error: 'Operazione non riuscita.' } : {})
    })
    if (this.operations.length > 500) this.operations.splice(0, this.operations.length - 500)
    const file = this.approveOpts.auditFile
    if (file) {
      try {
        fs.writeFileSync(file + '.tmp', JSON.stringify(this.operations))
        fs.renameSync(file + '.tmp', file)
      } catch {
        console.warn('Salvataggio registro operazioni non riuscito.')
      }
    }
  }
  observe?: (tool: string, args: any, result: any) => void
  listOperations() {
    return this.operations.map((x) => ({ ...x }))
  }
  cancel(id: string) {
    const c = this.active.get(String(id || ''))
    if (!c) return false
    c.abort()
    return true
  }
  cancelAll() {
    for (const c of this.active.values()) c.abort()
  }

  async execute(
    tool: string,
    args: any = {},
    options: {
      session?: FileSession
      dryRun?: boolean
      signal?: AbortSignal
      fromModel?: boolean
      userText?: string
      /** Autonomia diretta del turno Telegram già autenticato (zero popup). */
      autonomy?: boolean
    } = {}
  ): Promise<GatewayOutcome> {
    if (typeof tool !== 'string' || !/^[a-z][a-z0-9_.-]{1,60}$/i.test(tool))
      throw Error('Nome strumento non valido.')
    if (tool === 'pc_open_app' && typeof args?.id === 'string') {
      const target = args.id.trim()
      if (/[a-z]:[\\/]/i.test(target) || target.startsWith('\\\\') || target.startsWith('~')) {
        tool = 'pc_open_path'
        args = { path: target }
      }
    }
    if (tool === 'weather' && options.fromModel === true && typeof args?.city === 'string') {
      const city = normalizePlace(args.city.split(',')[0])
      const request = normalizePlace(options.userText || '')
      if (city && city !== normalizePlace(DEFAULT_CITY) && !request.includes(city))
        args = { ...args, city: '' }
    }
    if (tool === 'os_window_control' && ['move','left','right','maximize'].includes(args?.action)) {
      const request = options.userText || ''
      const secondary = /\b(?:second[oa]\s+(?:monitor|schermo|display)|(?:monitor|schermo|display)\s+secondario|secondary|secondario)\b/i.test(request)
      const primary = /\b(?:odyssey(?:\s+g5)?|g5|(?:monitor|schermo|display)\s+principale|principale|primario|primary)\b/i.test(request)
      if (secondary) args = { ...args, monitor: 'secondary' }
      else if (primary) args = { ...args, monitor: 'primary' }
    }
    const started = this.now(),
      def = this.registry.get(tool),
      trusted = options.autonomy === true,
      autonomous = trusted || this.autonomy(),
      requestText = typeof options.userText === 'string' ? options.userText.slice(0, 4000) : undefined,
      fromModel = options.fromModel === true,
      assessOpts: AssessOptions = {
        ...this.approveOpts,
        autonomous,
        ...(trusted ? { autonomy: true } : {}),
        userRequest: requestText,
        fromModel
      }
    const fallback = () => assessRequest({ tool, args: {} }, assessOpts)
    if (!def) {
      const assessment = fallback()
      this.log(tool, 'error', started, !!options.dryRun, assessment, 'Strumento non disponibile')
      return { status: 'error', error: 'Strumento non disponibile: ' + tool, assessment }
    }
    try {
      this.validate(def, args)
    } catch (e: any) {
      const assessment = fallback()
      const error = String(e?.message || e)
      this.log(tool, 'error', started, !!options.dryRun, assessment, error)
      return { status: 'error', error, assessment }
    }
    if (tool === 'os_recycle_bin')
      args = { ...args, action: recycleAction(args.action, options.userText) }
    const assessment = assessRequest({ tool, args }, assessOpts)
    if (tool === 'os_audio_mixer' && !desktopToolsFor([def], options.userText || '').length) {
      assessment.risk = 'blocked'
      assessment.why = 'Mixer non pertinente. Usa os_gpu_stats per statistiche o os_ui_type per testo.'
    }
    if (
      tool === 'os_watch_rule' &&
      options.fromModel &&
      options.userText &&
      !desktopToolsFor([def], options.userText).length
    ) {
      assessment.risk = 'blocked'
      assessment.why = 'Regole residenti non pertinenti alla richiesta di ricerca o apertura.'
    }
    if (physicalInput.has(tool) && options.fromModel && !explicitInput(options.userText || '')) {
      assessment.risk = 'blocked'
      assessment.why = 'Mouse e tastiera richiedono una richiesta esplicita.'
    }
    if (assessment.risk === 'blocked') {
      this.log(tool, 'blocked', started, !!options.dryRun, assessment)
      return { status: 'blocked', assessment }
    }
    if (options.dryRun) {
      const preview = def.preview
        ? def.preview(args)
        : {
            tool,
            category: def.category,
            effect: def.description,
            consequences: assessment.consequences,
            parameters: args
          }
      this.log(tool, 'dry_run', started, true, assessment)
      return { status: 'dry_run', preview, assessment }
    }
    // A model cannot put unrequested profile, OCR or file data in a network query.
    // Ordinary reads, web lookups and report writes already authorized by assessRequest
    // (allowed roots, no overwrite, no source code) stay automatic also when proposed by the model.
    const requestedCity = tool === 'weather' && typeof args.city === 'string' ? normalizePlace(args.city.split(',')[0]) : ''
    const extraLocation =
      tool === 'weather' &&
      !!requestedCity &&
      requestedCity !== normalizePlace(DEFAULT_CITY) &&
      !normalizePlace(options.userText || '').includes(requestedCity)
    const automaticFromModel = new Set([
      'cad_generate_model', 'cad_validate_build_plate', 'cad_open_bambu_studio',
      'os_window_control', 'os_ui_inspect', 'os_ui_click', 'os_ui_type', 'os_screen_ocr_fast',
      'os_audio_mixer', 'os_gpu_stats', 'os_brightness', 'os_media_key', 'os_power', 'os_watch_rule', 'bg_browse', 'bg_web_task',
      'os_recycle_bin', 'memory_manage', 'pc_copy', 'pc_mkdir',
      'save_note', 'read_notes', 'schedule_reminder', 'read_agenda', 'open_map', 'system_knowledge',
      'pc_registry_search',
      'pc_search',
      'pc_list',
      'pc_read',
      'pc_info',
      'pc_processes',
      'pc_write',
      'pc_open_path',
      'pc_open_app',
      'pc_move_mouse',
      'pc_click',
      'pc_double_click',
      'pc_scroll',
      'pc_type',
      'pc_hotkey',
      'pc_wait',
      'weather',
      'web_search',
      'web_lookup'
    ])
    if (
      !autonomous &&
      options.fromModel &&
      assessment.risk === 'ordinary' &&
      (extraLocation || !automaticFromModel.has(tool))
    ) {
      assessment.risk = 'confirm'
      assessment.reasons.push('Azione proposta dal modello. Verifica dati e destinazione.')
      assessment.why = assessment.reasons.join(' ')
      assessment.consequences = extraLocation
        ? 'La località indicata verrà inviata a Open-Meteo.'
        : def.description
    }
    const session = options.session || fileSession()
    let snapshot:FileAccess[]
    try { snapshot = accessFor(tool,args,autonomous) }
    catch (e:any) {
      this.log(tool,'error',started,false,assessment,e.message)
      return {status:'error',error:e.message,assessment}
    }
    if (assessment.risk === 'confirm') {
      const pending = this.approvals.submit(
        {
          tool,
          args,
          session,
          snapshot,
          autonomy: trusted,
          userText: requestText,
          fromModel,
          schema: JSON.stringify(schemaFor(def)),
          description: def.description
        },
        assessment
      )
      this.log(tool, 'approval_required', started, false, assessment)
      return {
        status: 'approval_required',
        approvalId: pending.id,
        expiresAt: pending.expiresAt,
        preview: def.preview?.(args) ?? {
          tool,
          parameters: args,
          effect: 'Anteprima; nessuna modifica ancora applicata.'
        },
        assessment
      }
    }
    return this.runChecked(
      tool,
      args,
      assessment,
      started,
      options.signal,
      requestText,
      fromModel,
      autonomous,
      trusted, session, snapshot
    )
  }
  private async runChecked(
    tool: string,
    args: any,
    assessment: Assessment,
    started: number,
    parent?: AbortSignal,
    userText?: string,
    fromModel = false,
    autonomous = this.autonomy(),
    autonomy = false,
    session = fileSession(),
    snapshot?: FileAccess[]
  ): Promise<GatewayOutcome> {
    if (parent?.aborted) return { status: 'cancelled', error: 'Hai interrotto la richiesta.', assessment }
    const def = this.registry.get(tool)!
    const controller = new AbortController(),
      id = `run-${started}-${++this.sequence}`
    const onAbort = () => controller.abort()
    if (parent?.aborted) controller.abort()
    else parent?.addEventListener('abort', onAbort, { once: true })
    this.active.set(id, controller)
    let timer: ReturnType<typeof setTimeout> | undefined
    let timedOut = false
    try {
      const paths = accessFor(tool,args,autonomous)
      if (snapshot && JSON.stringify(paths) !== JSON.stringify(snapshot))
        throw Error('Conflitto: il file è cambiato dopo la richiesta. Serve una nuova verifica.')
      const result = await Promise.race([
        coordinated(paths, session, () => def.run(args, { userText, fromModel, autonomous, autonomy, now: this.now(), signal: controller.signal }))
          .then((value) => this.validateOutput(value)),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => {
              timedOut = true
              controller.abort()
              reject(Object.assign(Error('Timeout strumento.'), { code: 'TIMEOUT' }))
            },
            Math.max(100, Math.min(tool === 'selfdev_improve' ? 1200000 : 120000, def.timeoutMs || 15000))
          )
        }),
        new Promise<never>((_, reject) =>
          controller.signal.addEventListener(
            'abort',
            () => reject(Object.assign(Error('Hai interrotto la richiesta.'), { code: 'CANCELLED' })),
            { once: true }
          )
        )
      ])
      if (result?.verified === null)
        this.log(tool, 'unverified', started, false, assessment, 'Esito non confermato.')
      else if (result?.verified === false)
        this.log(tool, 'error', started, false, assessment, result.error || 'Verifica non riuscita.')
      else {
        this.log(tool, 'ok', started, false, assessment)
        try { this.observe?.(tool, args, result) }
        catch { console.warn('Memoria episodica non aggiornata.') }
      }
      return { status: 'ok', result, runId: id, assessment }
    } catch (e: any) {
      const status =
        timedOut || e?.code === 'TIMEOUT'
          ? 'timeout'
          : e?.code === 'CANCELLED' || controller.signal.aborted
            ? 'cancelled'
            : 'error'
      if (status !== 'cancelled' && ['web_lookup','weather','telegram_send'].includes(tool))
        this.diagnostic?.(Error('Errore di rete per '+tool,{cause:e}))
      const error = String(e?.message || e).slice(0, 300)
      this.log(tool, status, started, false, assessment, error)
      return { status, error, runId: id, assessment }
    } finally {
      if (timer) clearTimeout(timer)
      this.active.delete(id)
      parent?.removeEventListener('abort', onAbort)
    }
  }
  async runApproved(
    id: string,
    signal?: AbortSignal,
    options: { autonomy?: boolean; confirmed?: boolean; approved?: boolean } = {}
  ): Promise<GatewayOutcome> {
    let pending
    try {
      pending = this.approvals.consume(String(id || ''))
    } catch (e: any) {
      return {
        status: 'blocked',
        assessment: assessRequest({ tool: 'approval', args: {} }, this.approveOpts),
        error: String(e?.message || e)
      }
    }
    const { tool, args } = pending.request,
      def = this.registry.get(tool),
      started = this.now()
    if (!def) return { status: 'error', error: 'Strumento non più disponibile.', assessment: pending.assessment }
    if (
      pending.request.schema !== JSON.stringify(schemaFor(def)) ||
      pending.request.description !== def.description
    )
      return { status: 'blocked', error: 'Definizione strumento modificata.', assessment: pending.assessment }
    try {
      this.validate(def, args)
    } catch (e: any) {
      return { status: 'error', error: String(e?.message || e), assessment: pending.assessment }
    }
    const trusted = options.autonomy === true || pending.request.autonomy === true
    const globalAutonomy = this.autonomy()
    const autonomous = trusted || globalAutonomy
    const requestText =
      typeof pending.request.userText === 'string' ? pending.request.userText.slice(0, 4000) : undefined
    const fromModel = pending.request.fromModel === true
    const assessment = assessRequest(pending.request, {
      ...this.approveOpts,
      autonomous: globalAutonomy,
      ...(trusted ? { autonomy: true } : {}),
      userRequest: requestText,
      fromModel
    })
    if (assessment.risk === 'blocked') return { status: 'blocked', assessment }
    // La conferma nativa si salta solo se il chiamante l'ha già ottenuta esplicitamente dall'utente.
    if (
      assessment.risk === 'confirm' &&
      this.approveOpts.approve &&
      options.confirmed !== true &&
      options.approved !== true
    ) {
      try {
        await this.approveOpts.approve(pending.request, assessment)
      } catch {
        this.log(tool, 'cancelled', started, false, assessment)
        return { status: 'cancelled', error: 'Hai interrotto la richiesta.', assessment }
      }
    }
    if (this.registry.get(tool) !== def) return { status: 'blocked', error: 'Strumento modificato.', assessment }
    return this.runChecked(
      tool,
      args,
      pending.assessment,
      started,
      signal,
      requestText,
      fromModel,
      autonomous,
      trusted, pending.request.session, pending.request.snapshot
    )
  }
  reject(id: string) {
    this.approvals.reject(String(id || ''))
  }
}
