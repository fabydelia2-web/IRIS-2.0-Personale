import fs from 'node:fs'
import path from 'node:path'
import { updateBrains, type BrainConfig } from './brain-router'
import type { ToolRegistry } from './tools'
import type { IrisBrowser } from './headless-browser'

type Box = { encrypt: (s: string) => Promise<string>; decrypt: (s: string) => Promise<{ result: string }> }
export class EncryptedFile<T> {
  private tail = Promise.resolve()
  constructor(
    private file: string,
    private box: Box,
    private initial: T
  ) {}
  async get(): Promise<T> {
    await this.tail
    return this.read()
  }
  private async read(): Promise<T> {
    if (!fs.existsSync(this.file)) return structuredClone(this.initial)
    const { cipher } = JSON.parse(fs.readFileSync(this.file, 'utf8'))
    return JSON.parse((await this.box.decrypt(cipher)).result)
  }
  update(change: (value: T) => T, signal?: AbortSignal) {
    const job = this.tail.then(async () => {
      const value = change(await this.read())
      const cipher = await this.box.encrypt(JSON.stringify(value))
      signal?.throwIfAborted()
      fs.mkdirSync(path.dirname(this.file), { recursive: true })
      fs.writeFileSync(this.file + '.tmp', JSON.stringify({ cipher }))
      fs.renameSync(this.file + '.tmp', this.file)
      return value
    })
    this.tail = job.then(
      () => {},
      () => {}
    )
    return job
  }
}
export const consoles = {
  groq: 'https://console.groq.com/keys',
  openrouter: 'https://openrouter.ai/settings/keys',
  mistral: 'https://console.mistral.ai/api-keys/',
  github: 'https://github.com/settings/tokens'
}
export function consoleUrl(provider: string) {
  if (!Object.hasOwn(consoles, provider)) throw Error('Console non supportata.')
  return consoles[provider]
}
export async function importBrainKey(cfg: BrainConfig, id: string, key: string, encrypt: Box['encrypt']) {
  if (!['groq', 'openrouter', 'mistral'].includes(id) || !/^[a-zA-Z0-9._-]{20,300}$/.test(key))
    throw Error('Provider o chiave non validi.')
  const row = cfg.providers.find((p) => p.id === id)!
  return updateBrains(cfg, { providers: [{ ...row, key }] }, encrypt)
}
type Identity = {
  name: string
  email: string
  notes: string
  credentials: Record<string, { login: string; secret: string }>
}
export class IrisIdentity {
  private store: EncryptedFile<Identity>
  constructor(file: string, box: Box) {
    this.store = new EncryptedFile<Identity>(file, box, {
      name: 'IRIS',
      email: '',
      notes: '',
      credentials: {}
    })
  }
  async profile() {
    const { credentials, ...profile } = await this.store.get()
    return { ...profile, sites: Object.keys(credentials) }
  }
  async save(d: any) {
    await this.store.update((old) => ({
      ...old,
      name: String(d.name || 'IRIS').slice(0, 100),
      email: String(d.email || '').slice(0, 320),
      notes: String(d.notes || '').slice(0, 4000)
    }))
    return this.profile()
  }
  async credential(site: string, login: string, secret: string) {
    const url = new URL(site.includes('://') ? site : 'https://' + site)
    if (url.protocol !== 'https:' || !secret?.trim()) throw Error('Inserisci sito HTTPS e credenziale.')
    await this.store.update((old) => ({
      ...old,
      credentials: { ...old.credentials, [url.origin]: { login: String(login || ''), secret } }
    }))
    return { saved: true, site: url.origin }
  }
}

export function registerIdentity(
  registry: ToolRegistry,
  id: IrisIdentity,
  browser: IrisBrowser,
  importKey: (provider: string, key: string) => Promise<void>
) {
  const str = (description: string) => ({ type: 'string' as const, description })
  registry.register({
    name: 'iris_identity_browser',
    category: 'network',
    agent: 'Research Agent',
    risk: 'sensitive',
    timeoutMs: 120000,
    description:
      'Browser persistente IRIS. Apri URL HTTPS nel profilo. Per salvare credenziali o importare una chiave seleziona il valore nella finestra visibile e conferma sul PC. Mai includere segreti nei parametri.',
    params: {
      action: {
        ...str('Azione'),
        required: true,
        enum: ['open_visible', 'browse_profile', 'auto_fetch_api_key', 'save_credential', 'list_credentials']
      },
      url: str('URL HTTPS'),
      provider: str('groq, openrouter, mistral, github'),
      login: str('Nome account')
    },
    async run(a, { signal }) {
      if (a.action === 'list_credentials') return { sites: (await id.profile()).sites }
      if (a.action === 'save_credential') {
        const secret = await browser.selection(a.url, signal)
        return id.credential(a.url, a.login, secret)
      }
      if (a.action === 'auto_fetch_api_key') {
        const url = consoleUrl(a.provider)
        if (!browser.at(url))
          return {
            ...(await browser.open(url)),
            message: 'Seleziona la nuova chiave nella console e ripeti per importarla.'
          }
        const key = await browser.selection(url, signal)
        if (a.provider === 'github') return id.credential(url, a.login, key)
        await importKey(a.provider, key)
        return { updated: a.provider }
      }
      if (a.action === 'browse_profile') return browser.browse(a.url, signal)
      return browser.open(a.url)
    }
  })
}
