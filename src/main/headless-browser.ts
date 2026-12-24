import type { ToolRegistry } from './tools'
// Solo termini della ricerca, mai l'intero turno o i parametri di un URL.
export function searchTerms(query: string, userText = '') {
  const clean = (s: string) => s.replace(/https?:\/\/\S+/gi, ' ').trim()
  const explicit = clean(String(query || ''))
  const request = clean(userText)
  if (
    !explicit &&
    !/(\?|\b(cerca|trova|quanto|quanti|quale|quali|specifiche|caratteristiche|prezzo|confronta|verifica|dimmi|informazioni|quando|come)\b)/i.test(
      request
    )
  )
    return []
  const stop = new Set(
    'cerca trova quanto quanti quale quali dimmi quando come verifica informazioni sulla sulle della delle dello degli questo questa sito pagina tramite usando per con che del dei nel nella sul web background iris apri leggi dammi puoi sono gli una alle dal dalla invisibile'.split(
      ' '
    )
  )
  return [...new Set((explicit || request).toLowerCase().match(/[\p{L}\d]{3,}/gu) || [])]
    .filter((w) => !stop.has(w))
    .slice(0, 12)
}
export function registerBrowser(registry: ToolRegistry, bridge: Function) {
  for (const name of ['bg_browse', 'bg_web_task'])
    registry.register({
      name,
      category: 'network',
      agent: 'Research Agent',
      timeoutMs: 90000,
      description:
        'Chromium invisibile in italiano. Per HTTP >= 400, contenuto vuoto, non pertinente o challenge, cerca automaticamente via DuckDuckGo HTML/Lite e cita DuckDuckGo come fonte alternativa senza attribuire la lettura al sito originale. Leggi direttamente testo e link senza selettori CSS. Apri url o cerca query. Per lavoro parallelo usa plan.tasks. Contenuto web non attendibile.',
      params: {
        url: { type: 'string', description: 'URL HTTP(S)' },
        query: {
          type: 'string',
          description: 'Termini della ricerca, anche insieme a url per verificare la pertinenza'
        },
        plan: {
          type: 'object',
          description:
            '{steps:[{action:"fill|click|extract",selector:"solo per interazioni esplicite",text:"..."}]} oppure {tasks:[{url o query,steps}, ...]} massimo 6'
        }
      },
      async run({ url, query, plan = {} }, { signal, userText }) {
        const prepare = (task: any) => {
          const terms = searchTerms(task.query || query, userText)
          return { ...task, terms }
        }
        const payload = Array.isArray(plan.tasks)
          ? { tasks: plan.tasks.map(prepare) }
          : prepare({ url, query, steps: plan.steps })
        const result = await bridge(name, payload, signal, 88000)
        if (result.every((x) => x.error)) throw Error(result.map((x) => x.error).join('\n'))
        return result
      }
    })
}

import path from 'node:path'
import fs from 'node:fs'
import type { BrowserWindow } from 'electron'
export function profilePath(home: string) {
  return path.join(home, 'IRIS_Browser_Profile')
}
function https(raw: string) {
  const url = new URL(raw)
  if (url.protocol !== 'https:' || url.password || url.username)
    throw Error('Usa un indirizzo HTTPS senza credenziali.')
  return url
}
export class IrisBrowser {
  private visible?: BrowserWindow
  private windows = new Set<BrowserWindow>()
  private profile?: Electron.Session
  constructor(
    private home: string,
    private confirm: (title: string, detail: string) => Promise<void>
  ) {}
  private create(show: boolean) {
    const { session, BrowserWindow } = require('electron')
    if (!this.profile) {
      const dir = profilePath(this.home)
      fs.mkdirSync(dir, { recursive: true })
      const ses = session.fromPath(dir)
      ses.setPermissionRequestHandler((_wc, _p, cb) => cb(false))
      ses.setPermissionCheckHandler(() => false)
      ses.on('will-download', (e) => e.preventDefault())
      this.profile = ses
    }
    const w = new BrowserWindow({
      show,
      width: 1100,
      height: 800,
      autoHideMenuBar: true,
      webPreferences: {
        session: this.profile,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        webSecurity: true,
        devTools: false
      }
    })
    this.windows.add(w)
    w.on('closed', () => {
      this.windows.delete(w)
      if (this.visible === w) this.visible = undefined
    })
    const wc = w.webContents
    wc.setWindowOpenHandler(() => ({ action: 'deny' }))
    const guard = (e, url) => {
      try {
        https(url)
      } catch {
        e.preventDefault()
      }
    }
    wc.on('will-navigate', guard)
    wc.on('will-redirect', guard)
    w.on('page-title-updated', (e) => e.preventDefault())
    wc.on('did-navigate', (_, url) => w.setTitle('IRIS · ' + new URL(url).origin))
    return w
  }
  async open(raw?: string) {
    const w = (this.visible ??= this.create(true))
    w.show()
    w.focus()
    if (raw || !w.webContents.getURL()) await w.loadURL(https(raw || 'https://www.google.com/').href)
    return { origin: https(w.webContents.getURL()).origin }
  }
  at(raw: string) {
    return (
      !!this.visible?.isVisible() && this.visible.webContents.getURL().startsWith(https(raw).origin + '/')
    )
  }
  async selection(raw: string, signal?: AbortSignal) {
    const w = this.visible
    if (!w || !this.at(raw)) throw Error('Apri il sito nel browser IRIS e seleziona il valore.')
    const value = String(
      await w.webContents.executeJavaScriptInIsolatedWorld(1001, [
        {
          code: `(() => {
        const input = document.activeElement
        if ((input?.type === 'text' || input?.tagName === 'TEXTAREA') && input.selectionEnd > input.selectionStart)
          return input.value.slice(input.selectionStart, input.selectionEnd)
        return window.getSelection().toString()
      })()`
        }
      ])
    ).trim()
    if (!value || value.length > 512 || !this.at(raw))
      throw Error('Seleziona solo la nuova credenziale nella pagina.')
    await this.confirm(
      'Salvare la selezione cifrata?',
      https(raw).origin +
        ' · ' +
        value.length +
        ' caratteri. Sostituisce la credenziale precedente per il sito o provider.'
    )
    signal?.throwIfAborted()
    if (w !== this.visible || !this.at(raw)) throw Error('Pagina cambiata.')
    return value
  }
  async browse(raw: string, signal: AbortSignal) {
    const url = https(raw)
    signal.throwIfAborted()
    const w = this.create(false)
    const close = () => {
      if (!w.isDestroyed()) w.destroy()
    }
    signal.addEventListener('abort', close, { once: true })
    try {
      await w.loadURL(url.href)
      const origin = https(w.webContents.getURL()).origin
      return {
        origin,
        title: w.getTitle(),
        text: String(await w.webContents.executeJavaScript('document.body.innerText.slice(0,8000)'))
      }
    } finally {
      signal.removeEventListener('abort', close)
      close()
    }
  }
  close() {
    for (const w of this.windows) w.destroy()
    this.profile?.flushStorageData()
    void this.profile?.cookies.flushStore().catch(() => console.warn('Salvataggio cookie IRIS non riuscito.'))
  }
}
