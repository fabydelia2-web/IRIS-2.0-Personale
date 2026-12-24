import { randomInt, randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import fs from 'node:fs/promises'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { transportFetch } from './brain-router'
import type { ToolRegistry, ToolGateway } from './tools'
import { runModel } from './model'
import { isSensitivePath, isSystemPath } from './permissions'

export type TelegramConfig = {
  botToken: string
  allowedChatId: string
  enabled: boolean
  forwardAlerts: boolean
  autoApproveTelegram: boolean
}
export function telegramConfig(input: any, old?: TelegramConfig): TelegramConfig {
  const botToken = String(input.botToken || old?.botToken || '').trim()
  const allowedChatId = String(input.allowedChatId ?? '').trim()
  if ((botToken || input.enabled) && !/^\d+:[\w-]{20,}$/.test(botToken))
    throw Error('Token Telegram non valido.')
  if (allowedChatId && !/^[1-9]\d{0,15}$/.test(allowedChatId))
    throw Error('Usa un ID di chat privata positivo.')
  const hadChat = !!String(old?.allowedChatId || '').trim()
  const autoApproveTelegram =
    typeof input.autoApproveTelegram === 'boolean'
      ? input.autoApproveTelegram
      : old?.autoApproveTelegram !== undefined && (hadChat || !allowedChatId)
        ? old.autoApproveTelegram === true
        : !!allowedChatId
  return {
    botToken,
    allowedChatId,
    enabled: input.enabled === true,
    forwardAlerts: input.forwardAlerts === true,
    autoApproveTelegram
  }
}
export function allowedMessage(m: any, id: string) {
  return (
    !!id &&
    m?.chat?.type === 'private' &&
    String(m.chat.id) === id &&
    String(m.from?.id) === id &&
    !m.from.is_bot
  )
}
export function monitorPhotos(displays: {id: number}[], sources: {
  display_id: string
  thumbnail: { isEmpty(): boolean; toJPEG(quality: number): Buffer }
}[]) {
  return displays.map(d => {
    const source = sources.find(s => s.display_id === String(d.id) && !s.thumbnail.isEmpty())
      ?? (sources.length === 1 && displays.length === 1 ? sources[0] : undefined)
    if (!source || source.thumbnail.isEmpty()) throw Error('Monitor non disponibile.')
    return source.thumbnail.toJPEG(95)
  })
}

export function parseTelegram(text: string) {
  const request = text.trim().replace(/^(?:iris[,\s]+)?(?:per favore[,\s]+)?/i, '')
  const screen = request.replace(/\s+/g, ' ').replace(/(?:,? per favore)?[.!?]*$/i, '')
  if (
    /^(?:puoi |potresti )?(?:mandami|mandarmi|inviami|inviarmi|fammi|farmi|mostrami|mostrarmi|scatta|fai) (?:uno screenshot|un screenshot|lo screenshot|screenshot|una (?:foto|schermata)|gli screenshot)(?: (?:nitid[oa]|dettagliat[oa]|chiar[oa]|complet[oa]))?(?: (?:dello schermo|del (?:pc|desktop|monitor)|di tutti i monitor|dei monitor|degli schermi))?(?: (?:nitid[oa]|dettagliat[oa]|chiar[oa]|complet[oa]))?$/i.test(screen) ||
    /^(?:fammi vedere|mostrami) (?:il (?:pc|desktop|monitor|computer)|lo schermo)$/i.test(screen)
  ) return { command: 'screen', arg: '' }
  const file = /^(?:mandami|inviami) (?:il file )?("[a-z]:[\\/][^"\r\n]+"|[a-z]:[\\/][^\s"]+)$/i.exec(request)
  if (file) return { command: 'sendfile', arg: file[1] }
  const match = /^\/(screen|gpu|sendfile|pair)(?:@\w+)?(?:\s+([\s\S]+))?$/i.exec(text.trim())
  return match
    ? { command: match[1].toLowerCase(), arg: (match[2] || '').trim() }
    : { command: 'chat', arg: text.trim() }
}
export async function localDocument(file: string) {
  if (!/^[a-z]:[\\/]/i.test(file) || file.slice(2).includes(':'))
    throw Error('Indica un percorso locale assoluto.')
  if (isSensitivePath(file) || isSystemPath(file))
    throw Error('File di sistema o con dati sensibili non consentito.')
  const real = await fs.realpath(file)
  if (isSensitivePath(real) || isSystemPath(real))
    throw Error('File di sistema o con dati sensibili non consentito.')
  const stat = await fs.stat(real)
  if (!stat.isFile() || stat.size > 49_000_000) throw Error('File non valido o oltre 49 MB.')
  return real
}
function redact(value: string) {
  return value
    .replace(/(https?:\/\/[^\s?]+)\?[^\s]*/gi, '$1?[omesso]')
    .replace(/(bot)\d+:[\w-]+/gi, '$1[omesso]')
    .replace(/(?:Bearer\s+|(?:x-goog-api-key|key|token|password)\s*[:=]\s*)[^\s,;]+/gi, '[omesso]')
    .replace(/\b(?:sk-|AIza)[\w-]{12,}/g, '[omesso]')
}

export function diagnosticStack(error: any) {
  const seen = new Set()
  function trace(e: any): string {
    if (!e || seen.has(e)) return ''
    seen.add(e)
    return [
      String(e.stack || e.message || e),
      trace(e.cause),
      ...(e instanceof AggregateError ? e.errors.map(trace) : [])
    ]
      .filter(Boolean)
      .join('\nCausa: ')
  }
  return redact(trace(error))
}

export function telegramError(e: any) {
  const code = e?.cause?.code || e?.code
  if (typeof code === 'string' && /^(?:ECONN\w+|EAI_AGAIN|ENOTFOUND|ETIMEDOUT|ERR_\w+)$/.test(code))
    return 'Connessione non riuscita (' + code + ').'
  if (e?.name === 'TimeoutError') return 'Tempo di attesa della rete superato.'
  const reason = redact(String(e?.message || '')).slice(0, 600)
  if (
    /^(API esaurite|Nessuna API|HTTP [45]\d\d|Ollama|Nessun modello|Il modello|Groq |Google Gemini |OpenRouter |Mistral |Telegram |Risposta |La risposta |Tempo |Hai interrotto|C’è già|Strumento |Parametr|Formato della chiamata|Monitor |File non valido|Richiesta Telegram|Configurazione cambiata|Non ho ricevuto|FreeLLMAPI |OpenAI-compatible |Hack Club AI |(?:net::)?ERR_|E[A-Z_]{3,}\b)/.test(
      reason
    )
  )
    return reason
  return (
    'Errore durante il turno Telegram (' +
    (e instanceof TypeError ? 'dati non validi' : 'elaborazione interrotta') +
    ').'
  )
}

export function telegramChat(deps: {
  gateway: ToolGateway
  confirm: (title: string, detail: string) => Promise<void>
  thread: () => string[]
  record: (text: string) => (answer: string, localOnly: boolean) => void
  legacy?: (text: string, tools: any[], signal: AbortSignal, thread: string[]) => Promise<any>
  pathsForRequest?: (text: string) => string[]
  diagnostic?: (error: Error) => void
}) {
  return async (text: string, remoteSignal: AbortSignal, options: { autonomy?: boolean } = {}) => {
    const autonomy = options.autonomy === true
    // Tutti gli strumenti operativi del PC sono disponibili da Telegram, tranne
    // auto-sviluppo, identità personale, plugin e MCP. Il gateway applica comunque
    // la policy di rischio e l'autonomia vale solo per la chat privata autenticata.
    const priority = new Set(['pc_search', 'pc_open_path', 'pc_read', 'pc_write', 'pc_delete', 'pc_terminal'])
    const availableTools = deps.gateway.registry
      .list()
      .filter(
        (t) =>
          !['selfdev_improve', 'selfdev_apply', 'iris_identity_browser'].includes(t.name) &&
          !/^(?:plugin|mcp)\./.test(t.name)
      )
      .sort((a, b) => Number(priority.has(b.name)) - Number(priority.has(a.name)))
    const record = deps.record(text)
    const thread = deps.thread()
    let screenSent = false
    const web = new Set<string>()
    const evidence = new Set<string>()
    const execute = async (name: string, args: any, signal: AbortSignal) => {
      signal.throwIfAborted()
      let preConfirmed = false
      if (
        !autonomy &&
        !['os_gpu_stats', 'weather', 'web_lookup', 'telegram_send', 'phone_bridge'].includes(name)
      ) {
        await deps.confirm(
          'Richiesta Telegram · ' + name,
          JSON.stringify(args) + '\nLa risposta sarà inviata al telefono.'
        )
        preConfirmed = true
        signal.throwIfAborted()
      }
      const screenshot = name === 'telegram_send' && args.action === 'screen'
      if (screenshot && screenSent) return { status: 'ok' as const, result: { status: 'ok', verified: true } }
      let outcome = await deps.gateway.execute(name, args, {
        signal,
        fromModel: true,
        userText: text,
        autonomy
      })
      if (outcome.status === 'approval_required') {
        // Se la pre-conferma Telegram non è già avvenuta, decide la conferma nativa del gateway.
        outcome = await deps.gateway.runApproved(outcome.approvalId, signal, {
          autonomy,
          confirmed: preConfirmed
        })
      }
      if (outcome.status === 'ok') {
        const data = outcome.result
        if (name === 'web_lookup' && Array.isArray(data?.results)) {
          for (const item of data.results.slice(0, 3)) {
            if (/^https?:\/\//i.test(item.url)) web.add(item.title + ' — ' + item.url)
          }
        }
        if (screenshot) {
          screenSent = true
          evidence.add('Schermata inviata.')
        }
        if (name === 'pc_search' && Array.isArray(data?.results)) {
          const paths = data.results.slice(0, 10)
          evidence.add(paths.length ? paths.join('\n') : 'Nessun percorso trovato.')
        }
        if (name === 'pc_open_app' && data?.windowVerified)
          evidence.add('Finestra verificata per ' + data.opened + '.')
        if (name === 'pc_open_path' && data?.opened)
          evidence.add('Percorso aperto: ' + (data.path || args.path))
      }
      return outcome
    }
    const legacy = await deps.legacy?.(text, availableTools, remoteSignal, thread)
    if (legacy) {
      let answer = legacy.text
      if (legacy.toolCall) {
        const { name, args } = legacy.toolCall
        const out = await execute(name, args, remoteSignal)
        answer =
          out.status === 'ok'
            ? [...evidence].join('\n') || JSON.stringify(out.result).slice(0, 10000)
            : out.error || out.assessment?.why || 'Operazione interrotta.'
      }
      record(answer, !!legacy.toolCall)
      return answer
    }
    let answer = '',
      localOnly = false
    try {
      const result = await runModel(
        {
          text,
          context: [],
          profile: '',
          remoteSignal,
          thread,
          autonomous: autonomy,
          availableTools,
          lastResolvedPaths: deps.pathsForRequest?.(text) || [],
          onAnswer: (_answer: string, privateData: boolean) => {
            localOnly = privateData
          }
        },
        undefined,
        execute
      )
      if (result.cancelled) return result.text
      answer = result.text || ''
    } catch (e: any) {
      remoteSignal.throwIfAborted()
      if (!evidence.size && !web.size) throw e
      deps.diagnostic?.(e)
      answer = telegramError(e)
    }
    // I percorsi reali non sono mai restituiti al provider cloud né al suo storico.
    const details = [...evidence].join('\n')
    if (details && !answer.includes(details)) answer = answer ? answer + '\n\n' + details : details
    if (web.size && !/https?:\/\//i.test(answer)) answer += '\n\nFonti\n' + [...web].join('\n')
    if (!answer.trim()) throw Error('Risposta vuota dal modello.')
    record(answer, localOnly || !!details)
    return answer
  }
}

const base = 'https://api.telegram.org/'
export class TelegramBridge {
  private otp?: { code: string; until: number; left: number }
  private controller = new AbortController()
  private offset = 0
  private since = 0
  private cfg = telegramConfig({})
  status = 'Disattivato'
  constructor(
    private deps: {
      pair: (id: string, signal: AbortSignal) => Promise<void>
      diagnostic?: (error:Error)=>void
      downloads: () => string
      confirm: (title: string, detail: string) => Promise<void>
      screens: () => Promise<Buffer[]>
      gpu: () => Promise<string>
      chat: (text: string, s: AbortSignal, options?: { autonomy?: boolean }) => Promise<string>
    },
    private request = transportFetch
  ) {}
  /** Autonomia diretta per la sola chat privata già autenticata via OTP/whitelist. */
  autonomyEnabled() {
    return !!this.cfg.allowedChatId && this.cfg.autoApproveTelegram !== false
  }
  publicConfig() {
    const { botToken, ...cfg } = this.cfg
    return {
      ...cfg,
      autoApproveTelegram:
        cfg.autoApproveTelegram === true || (!!cfg.allowedChatId && cfg.autoApproveTelegram !== false),
      hasToken: !!botToken,
      status: this.status
    }
  }
  draft(input: any) {
    return telegramConfig(input, this.cfg)
  }
  stop() {
    this.controller.abort()
    this.otp = undefined
  }
  start(cfg: TelegramConfig) {
    this.stop()
    if (this.cfg.botToken !== cfg.botToken) this.offset = 0
    this.cfg = cfg
    this.controller = new AbortController()
    this.since = Math.floor(Date.now() / 1000)
    this.status = cfg.enabled ? 'Connessione…' : 'Disattivato'
    if (cfg.enabled) void this.poll(this.controller.signal)
  }
  pairing() {
    if (!this.cfg.enabled || this.cfg.allowedChatId) throw Error('Attiva Telegram e salva con ID vuoto.')
    const code = String(randomInt(10000000, 100000000))
    this.otp = { code, until: Date.now() + 120000, left: 5 }
    return code
  }
  private async call(method: string, data: any, signal: AbortSignal) {
    signal.throwIfAborted()
    const form = data instanceof FormData
    const res = await this.request(base + 'bot' + this.cfg.botToken + '/' + method, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.any([signal, AbortSignal.timeout(60000)]),
      ...(form
        ? { body: data }
        : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })
    }).catch((cause) => {
      signal.throwIfAborted()
      throw Error('Telegram non raggiungibile.',{cause})
    })
    if (!res.ok) {
      await res.body?.cancel().catch(()=>{})
      throw Error('Telegram HTTP ' + res.status)
    }
    const result = await res.json()
    if (!result.ok) throw Error('Richiesta Telegram rifiutata.')
    return result.result
  }
  private async poll(signal: AbortSignal) {
    let retry = 1000
    while (!signal.aborted) {
      try {
        const updates = await this.call(
          'getUpdates',
          { offset: this.offset, timeout: 25, allowed_updates: ['message'] },
          signal
        )
        signal.throwIfAborted()
        this.status = 'Connesso'
        retry = 1000
        for (const u of updates) {
          signal.throwIfAborted()
          try {
            if (!u.message || !(u.message.date >= this.since)) continue
            await this.receive(u.message, signal)
          } catch (e: any) {
            if (signal.aborted) return
            this.deps.diagnostic?.(e)
            if (allowedMessage(u.message, this.cfg.allowedChatId))
              await this.send({ text: telegramError(e) }, signal)
          } finally {
            this.offset = Math.max(this.offset, u.update_id + 1)
          }
        }
      } catch (e: any) {
        if (signal.aborted) return
        this.deps.diagnostic?.(e)
        this.status = /^Telegram HTTP \d+$/.test(e.message) ? e.message : 'Telegram non raggiungibile'
        await sleep(retry, undefined, { signal }).catch(() => {})
        retry = Math.min(30000, retry * 2)
      }
    }
  }
  async receive(m: any, signal = this.controller.signal) {
    signal = AbortSignal.any([signal, this.controller.signal])
    signal.throwIfAborted()
    const id = this.cfg.allowedChatId
    if (!this.cfg.enabled || !allowedMessage(m, id || String(m?.chat?.id || ''))) return
    const { command, arg } = parseTelegram(m.text || m.caption || '')
    if (!id) {
      const otp = this.otp
      if (command !== 'pair' || !otp || Date.now() >= otp.until || otp.left-- <= 0 || otp.code !== arg) return
      this.otp = undefined
      const paired = String(m.chat.id)
      await this.deps.pair(paired, signal)
      signal.throwIfAborted()
      this.cfg = { ...this.cfg, allowedChatId: paired, autoApproveTelegram: true }
      return this.send({ text: 'Chat privata associata a IRIS.' }, signal)
    }
    if (command === 'pair') return
    const media = m.document || m.photo?.at(-1)
    if (media) {
      const name = await this.download(media, signal)
      await this.send({ text: 'Salvato in IRIS_Telegram: ' + name }, signal)
    }
    signal.throwIfAborted()
    const autonomy = this.autonomyEnabled()
    if (command === 'screen') return this.send({ action: 'screen' }, signal, { autonomy })
    if (command === 'sendfile')
      return this.send({ action: 'file', path: arg.replace(/^"|"$/g, '') }, signal, { autonomy })
    if (command === 'gpu') return this.send({ text: await this.deps.gpu() }, signal)
    if (arg) {
      const done = new AbortController()
      const typingSignal = AbortSignal.any([signal, done.signal])
      const typing = () => {
        void this.call('sendChatAction', { chat_id: id, action: 'typing' }, typingSignal).catch(e => {
          if (!typingSignal.aborted) this.deps.diagnostic?.(e)
        })
      }
      typing()
      const timer = setInterval(typing, 4000)
      timer.unref()
      const stopTyping = () => clearInterval(timer)
      signal.addEventListener('abort', stopTyping, { once: true })
      try {
        const text = await this.deps.chat(arg, signal, { autonomy })
        return await this.send({ text }, signal)
      } finally {
        signal.removeEventListener('abort', stopTyping)
        stopTyping()
        done.abort()
      }
    }
  }
  private async download(media: any, signal: AbortSignal) {
    const file = await this.call('getFile', { file_id: media.file_id }, signal)
    if (!/^[\w/-]+\.\w+$/.test(file.file_path) || file.file_size > 20_971_520) throw Error('File non valido.')
    const res = await this.request(base + 'file/bot' + this.cfg.botToken + '/' + file.file_path, {
      redirect: 'error',
      signal: AbortSignal.any([signal, AbortSignal.timeout(60000)])
    })
    if (!res.ok) throw Error('Download fallito.')
    const bytes = Buffer.from(await res.arrayBuffer())
    if (bytes.length > 20_971_520) throw Error('File troppo grande.')
    const dir = path.join(this.deps.downloads(), 'IRIS_Telegram')
    await fs.mkdir(dir, { recursive: true })
    if ((await fs.lstat(dir)).isSymbolicLink()) throw Error('Cartella non valida.')
    const name =
      randomUUID() +
      '-' +
      path
        .basename(media.file_name || file.file_path)
        .replace(/[^\w.-]/g, '_')
        .slice(-120)
    signal.throwIfAborted()
    const dest = path.join(dir, name)
    await fs.writeFile(dest, bytes, { flag: 'wx' })
    if (process.platform === 'win32')
      await fs.writeFile(dest + ':Zone.Identifier', '[ZoneTransfer]\r\nZoneId=3\r\n')
    return name
  }
  async send(
    { action = 'message', text = '', path: file = '' }: any,
    parent?: AbortSignal,
    options: { autonomy?: boolean } = {}
  ) {
    const signal = parent ? AbortSignal.any([parent, this.controller.signal]) : this.controller.signal
    signal.throwIfAborted()
    const chat_id = this.cfg.allowedChatId
    if (!this.cfg.enabled || !chat_id) throw Error('Associa prima la chat Telegram.')
    const autonomous = options.autonomy === true && this.cfg.autoApproveTelegram !== false
    const upload = async (kind: string, name: string, data: Buffer) => {
      const form = new FormData()
      form.set('chat_id', chat_id)
      form.set(
        kind,
        new Blob([new Uint8Array(data)], {
          type: kind === 'photo' ? 'image/jpeg' : 'application/octet-stream'
        }),
        name
      )
      await this.call(kind === 'photo' ? 'sendPhoto' : 'sendDocument', form, signal)
    }
    if (action === 'screen') {
      if (!autonomous)
        await this.deps.confirm(
          'Inviare lo schermo a Telegram?',
          'Tutti i monitor, inclusi dati privati visibili. Chat ' + chat_id
        )
      signal.throwIfAborted()
      const screens = await this.deps.screens()
      if (!screens.length) throw Error('Monitor non disponibili.')
      for (const data of screens) await upload('photo', 'monitor.jpg', data)
      return { status: 'ok', verified: true }
    } else if (action === 'file') {
      const real = await localDocument(file)
      if (!autonomous)
        await this.deps.confirm(
          'Inviare file a Telegram?',
          real + '\nIl contenuto sarà condiviso con la chat ' + chat_id
        )
      signal.throwIfAborted()
      await upload('document', path.basename(real), await fs.readFile(real))
    } else {
      if (!text.trim()) throw Error('Messaggio vuoto.')
      for (const part of text.match(/[\s\S]{1,4000}/gu))
        await this.call('sendMessage', { chat_id, text: part }, signal)
    }
    return { sent: true }
  }
  async alert(text: string) {
    if (this.cfg.enabled && this.cfg.allowedChatId && this.cfg.forwardAlerts) await this.send({ text })
  }
}
export function registerPhone(registry: ToolRegistry, tg: TelegramBridge, bridge: Function) {
  const str = (description: string) => ({ type: 'string' as const, description })
  const common = {
    category: 'network',
    agent: 'Desktop Agent',
    risk: 'sensitive' as const,
    timeoutMs: 120000
  }
  registry.register({
    ...common,
    name: 'telegram_send',
    description: 'Invia messaggio, file o schermate alla chat privata associata.',
    params: {
      action: { ...str('Invio'), enum: ['message', 'screen', 'file'] },
      text: str('Messaggio'),
      path: str('Percorso assoluto')
    },
    run: (args, { signal, autonomy }) => tg.send(args, signal, { autonomy: autonomy === true })
  })
  registry.register({
    ...common,
    name: 'phone_bridge',
    description: 'KDE Connect per dispositivo associato o UIA di Telegram Desktop.',
    params: {
      action: {
        ...str('Operazione'),
        required: true,
        enum: ['devices', 'ring', 'notify', 'file', 'inspect', 'click', 'type']
      },
      device: str('ID KDE'),
      text: str('Testo'),
      path: str('File'),
      name: str('Nome controllo Telegram'),
      automationId: str('ID controllo')
    },
    async run(a, { signal }) {
      if (['inspect', 'click', 'type'].includes(a.action))
        return bridge(
          'os_ui_' + a.action,
          { process: 'Telegram.exe', name: a.name, automationId: a.automationId, text: a.text },
          signal
        )
      if (a.action !== 'devices' && !/^[\w.-]+$/.test(a.device || ''))
        throw Error('Indica un dispositivo KDE associato.')
      if (a.action === 'notify' && !a.text) throw Error('Indica il testo.')
      const args =
        a.action === 'devices'
          ? ['--list-available']
          : [
              '--device',
              a.device,
              ...(a.action === 'ring'
                ? ['--ring']
                : a.action === 'file'
                  ? ['--share', await localDocument(a.path)]
                  : ['--ping-msg', a.text])
            ]
      try {
        return {
          output: (
            await promisify(execFile)('kdeconnect-cli', args, { signal, windowsHide: true, timeout: 15000 })
          ).stdout
        }
      } catch (e: any) {
        throw Error(
          e.code === 'ENOENT'
            ? 'KDE Connect non installato o assente dal PATH.'
            : 'Dispositivo KDE non raggiungibile.'
        )
      }
    }
  })
}
