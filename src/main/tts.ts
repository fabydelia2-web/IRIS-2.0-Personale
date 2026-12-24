import { piperDefaults, readPiperSettings, type PiperSettings } from './piper'
import { normalizeSpeech } from '../shared/speech-text'
// Modular text-to-speech: local neural Piper (Paola), Windows SAPI fallback,
// FreeLLMAPI gateway and optional cloud providers (OpenAI-compatible, ElevenLabs, Azure Speech, Google Cloud).
// Cloud providers are opt-in, their keys are encrypted with Electron safeStorage by the caller.
// No Electron imports: adapters are injected so they can be unit-tested with a fake fetch.

export type VoiceProviderId = 'paola' | 'windows' | 'gateway' | 'openai' | 'elevenlabs' | 'azure' | 'google'
export const VOICE_PROVIDERS: VoiceProviderId[] = ['paola', 'windows', 'gateway', 'openai', 'elevenlabs', 'azure', 'google']
export const VOICE_PROVIDER_LABEL: Record<VoiceProviderId, string> = {
  paola: 'Paola · Piper neurale locale',
  windows: 'Windows · SAPI italiano',
  gateway: 'FreeLLMAPI · voce online',
  openai: 'OpenAI-compatibile / Kokoro locale',
  elevenlabs: 'ElevenLabs',
  azure: 'Azure Speech',
  google: 'Google Cloud TTS'
}
const MODEL_ID = /^[A-Za-z0-9][A-Za-z0-9_./:@-]{0,120}$/
const HTTP_URL = /^https?:\/\/[^\s]+$/i

export interface VoiceConfig {
  provider: VoiceProviderId
  fallback: boolean
  piper: PiperSettings
  openai: { baseUrl: string; model: string; voice: string; encrypted: string }
  elevenlabs: { voiceId: string; modelId: string; encrypted: string }
  azure: { region: string; voice: string; encrypted: string }
  google: { voice: string; languageCode: string; encrypted: string }
}

export const voiceDefaults = (): VoiceConfig => ({
  provider: 'paola',
  piper: piperDefaults(),
  fallback: true,
  openai: { baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini-tts', voice: 'alloy', encrypted: '' },
  elevenlabs: { voiceId: '', modelId: 'eleven_multilingual_v2', encrypted: '' },
  azure: { region: '', voice: 'it-IT-ElsaNeural', encrypted: '' },
  google: { voice: 'it-IT-Neural2-A', languageCode: 'it-IT', encrypted: '' }
})

export function readVoiceConfig(raw: any): VoiceConfig {
  const cfg = voiceDefaults()
  try {
    if (raw && typeof raw === 'object') {
      cfg.piper = readPiperSettings(raw.piper)
      cfg.provider = VOICE_PROVIDERS.includes(raw.provider) ? raw.provider : 'paola'
      cfg.fallback = raw.fallback !== false
      for (const id of ['openai', 'elevenlabs', 'azure', 'google']) {
        if (!raw[id]) continue
        for (const k of Object.keys(cfg[id])) if (typeof raw[id][k] === 'string') cfg[id][k] = raw[id][k]
      }
      if (!HTTP_URL.test(cfg.openai.baseUrl)) cfg.openai.baseUrl = voiceDefaults().openai.baseUrl
      for (const id of ['openai', 'elevenlabs', 'azure', 'google']) {
        const e = raw[id]?.encrypted
        cfg[id].encrypted = typeof e === 'string' && e.length < 8192 ? e : ''
      }
    }
  } catch {
    return voiceDefaults()
  }
  return cfg
}

export function publicVoiceConfig(cfg: VoiceConfig) {
  const view: any = {
    provider: cfg.provider,
    fallback: cfg.fallback,
    piper: cfg.piper
  }
  for (const id of ['openai', 'elevenlabs', 'azure', 'google']) {
    const { encrypted, ...rest } = cfg[id]
    view[id] = { ...rest, hasKey: !!encrypted }
  }
  return view
}

export interface SecretBox {
  encrypt(plain: string): Promise<string>
  decrypt(enc: string): Promise<{ result: string }>
}

export async function updateVoiceConfig(cfg: VoiceConfig, draft: any, box: SecretBox): Promise<VoiceConfig> {
  const next = readVoiceConfig(cfg)
  if (!draft || typeof draft !== 'object') throw Error('Configurazione voce non valida.')
  if (draft.piper) next.piper = readPiperSettings({ ...next.piper, ...draft.piper })
  if (draft.provider !== undefined) {
    if (!VOICE_PROVIDERS.includes(draft.provider)) throw Error('Provider vocale non riconosciuto.')
    next.provider = draft.provider
  }
  if (draft.fallback !== undefined) next.fallback = !!draft.fallback
  const clean = (v: any, re: RegExp, label: string) => {
    const s = String(v ?? '').trim()
    if (!re.test(s)) throw Error('Valore non valido per ' + label + '.')
    return s
  }
  if (draft.openai) {
    if (draft.openai.baseUrl !== undefined) next.openai.baseUrl = clean(draft.openai.baseUrl, HTTP_URL, 'URL OpenAI-compatibile').replace(/\/+$/, '')
    const endpoint=new URL(next.openai.baseUrl)
    if(endpoint.username || endpoint.password || endpoint.search || endpoint.hash ||
       (endpoint.protocol!=='https:' && !['127.0.0.1','localhost','[::1]'].includes(endpoint.hostname)))
      throw Error('Per un servizio vocale remoto serve HTTPS senza credenziali nell’indirizzo.')
    if(cfg.openai.encrypted && cfg.openai.baseUrl!==next.openai.baseUrl && !draft.openai.key?.trim() && !draft.openai.forget)
      throw Error('Reinserisci o rimuovi la chiave prima di cambiare endpoint vocale.')
    if (draft.openai.model !== undefined) next.openai.model = clean(draft.openai.model, MODEL_ID, 'modello OpenAI')
    if (draft.openai.voice !== undefined) next.openai.voice = clean(draft.openai.voice, MODEL_ID, 'voce OpenAI')
  }
  if (draft.elevenlabs) {
    if (draft.elevenlabs.voiceId !== undefined) next.elevenlabs.voiceId = String(draft.elevenlabs.voiceId).trim().slice(0, 80)
    if (draft.elevenlabs.modelId !== undefined) next.elevenlabs.modelId = clean(draft.elevenlabs.modelId, MODEL_ID, 'modello ElevenLabs')
  }
  if (draft.azure) {
    if (draft.azure.region !== undefined) next.azure.region = clean(draft.azure.region, /^[a-z0-9-]{2,32}$/i, 'area Azure')
    if (draft.azure.voice !== undefined) next.azure.voice = clean(draft.azure.voice, MODEL_ID, 'voce Azure')
  }
  if (draft.google) {
    if (draft.google.voice !== undefined) next.google.voice = clean(draft.google.voice, MODEL_ID, 'voce Google')
    if (draft.google.languageCode !== undefined) next.google.languageCode = clean(draft.google.languageCode, /^[a-z]{2}-[A-Z]{2}$/, 'lingua Google')
  }
  for (const id of ['openai', 'elevenlabs', 'azure', 'google'] as const) {
    const d = draft[id]
    if (!d) continue
    if (d.forget) {
      next[id].encrypted = ''
      continue
    }
    if (typeof d.key === 'string' && d.key.trim()) {
      const key = d.key.trim()
      if (!/^[\x21-\x7E]{4,2048}$/.test(key)) throw Error('La chiave non può contenere spazi o andare a capo.')
      next[id].encrypted = await box.encrypt(key)
    }
  }
  return next
}

const AUDIO_MAGIC = (b: Buffer) =>
  b.length > 120 &&
  (b.toString('ascii', 0, 4) === 'RIFF' || b.toString('ascii', 0, 4) === 'OggS' || b.toString('ascii', 0, 4) === 'fLaC' || b.toString('ascii', 4, 8) === 'ftyp' || b[0] === 0xff || b.toString('ascii', 0, 3) === 'ID3')

async function readAudio(res: Response, maxMb = 12): Promise<Buffer> {
  if (!res.ok) {
    await res.body?.cancel().catch(() => {})
    throw Error('HTTP ' + res.status)
  }
  if (!res.body) throw Error('Risposta audio vuota.')
  const parts: Buffer[] = []
  let size = 0
  for await (const chunk of res.body as any) {
    size += chunk.length
    if (size > maxMb * 1024 * 1024) throw Error('Audio troppo grande.')
    parts.push(Buffer.from(chunk))
  }
  const b = Buffer.concat(parts)
  if (!AUDIO_MAGIC(b)) throw Error('Risposta non audio.')
  return b
}

export interface TtsRuntime {
  paola(text: string, rate: number): Promise<Buffer>
  windows(text: string, rate: number): Promise<string>
  gateway?(text: string, rate: number, cfg: VoiceConfig, signal?: AbortSignal): Promise<Buffer>
  fetchImpl?: typeof fetch
  keyOf?: (encrypted: string) => Promise<string>
  signal?: AbortSignal
  notify?: (message: string) => void
}

export interface TtsResult {
  audioBase64: string
  mime: string
  provider: VoiceProviderId
  fallbackFrom?: VoiceProviderId
}

const b64 = (b: Buffer) => b.toString('base64')

async function cloudSpeech(id: 'openai' | 'elevenlabs' | 'azure' | 'google', text: string, cfg: VoiceConfig, rt: TtsRuntime, rate: number, key: string): Promise<Buffer> {
  const f = rt.fetchImpl || fetch
  const speed = Math.max(0.7, Math.min(1.3, 1 + rate * 0.07))
  if (id === 'openai') {
    const res = await f(cfg.openai.baseUrl.replace(/\/+$/, '') + '/audio/speech', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', Accept: 'audio/*' },
      body: JSON.stringify({ model: cfg.openai.model, voice: cfg.openai.voice, input: text, response_format: 'mp3', speed }),
      signal: rt.signal || AbortSignal.timeout(30000),
      redirect: 'error'
    })
    return readAudio(res)
  }
  if (id === 'elevenlabs') {
    if (!cfg.elevenlabs.voiceId) throw Error('Indica l’ID voce ElevenLabs.')
    const res = await f('https://api.elevenlabs.io/v1/text-to-speech/' + encodeURIComponent(cfg.elevenlabs.voiceId) + '?output_format=mp3_44100_128', {
      method: 'POST',
      headers: { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
      body: JSON.stringify({ text, model_id: cfg.elevenlabs.modelId }),
      signal: rt.signal || AbortSignal.timeout(30000),
      redirect: 'error'
    })
    return readAudio(res)
  }
  if (id === 'azure') {
    if (!cfg.azure.region) throw Error('Indica l’area Azure Speech.')
    const esc = (s: string) => s.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]!)
    const ssml = `<speak version="1.0" xml:lang="it-IT"><voice name="${esc(cfg.azure.voice)}"><prosody rate="${speed >= 1 ? '+' : ''}${Math.round((speed - 1) * 100)}%">${esc(text)}</prosody></voice></speak>`
    const res = await f('https://' + cfg.azure.region + '.tts.speech.microsoft.com/cognitiveservices/v1', {
      method: 'POST',
      headers: { 'Ocp-Apim-Subscription-Key': key, 'Content-Type': 'application/ssml+xml', 'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3', Accept: 'audio/mpeg' },
      body: ssml,
      signal: rt.signal || AbortSignal.timeout(30000),
      redirect: 'error'
    })
    return readAudio(res)
  }
  const res = await f('https://texttospeech.googleapis.com/v1/text:synthesize?key=' + encodeURIComponent(key), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ input: { text }, voice: { languageCode: cfg.google.languageCode, name: cfg.google.voice }, audioConfig: { audioEncoding: 'MP3', speakingRate: speed, pitch: 0 } }),
    signal: rt.signal || AbortSignal.timeout(30000),
    redirect: 'error'
  })
  if (!res.ok) throw Error('HTTP ' + res.status)
  const data = await res.json()
  const b = Buffer.from(String(data?.audioContent || ''), 'base64')
  if (!AUDIO_MAGIC(b)) throw Error('Risposta non audio.')
  return b
}

/** Synthesize speech with the chosen provider and optional local fallback chain. */
export async function synthesize(
  text: string,
  rate: number,
  cfg: VoiceConfig,
  rt: TtsRuntime
): Promise<TtsResult> {
  rt.signal?.throwIfAborted()
  const clean = normalizeSpeech(text).slice(0, 1550)
  if (!clean) throw Error('Testo da leggere mancante.')
  const notify = (m: string) => rt.notify?.(m)
  const provider = cfg.provider
  const tryCloud = async (id: VoiceProviderId): Promise<TtsResult | null> => {
    if (id === 'gateway') {
      if (!rt.gateway) return null
      const b = await rt.gateway(clean, rate, cfg, rt.signal)
      return { audioBase64: b64(b), mime: 'audio/mpeg', provider: 'gateway' }
    }
    if (id === 'openai' || id === 'elevenlabs' || id === 'azure' || id === 'google') {
      if (!cfg[id].encrypted) throw Error('Chiave ' + VOICE_PROVIDER_LABEL[id] + ' mancante.')
      if (!rt.keyOf) throw Error('Cassaforte chiavi non disponibile.')
      const key = await rt.keyOf(cfg[id].encrypted)
      const b = await cloudSpeech(id, clean, cfg, rt, rate, key)
      return { audioBase64: b64(b), mime: 'audio/mpeg', provider: id }
    }
    return null
  }
  let fallbackFrom: VoiceProviderId | undefined
  if (provider === 'paola') {
    try {
      return { audioBase64: b64(await rt.paola(clean, rate)), mime: 'audio/wav', provider: 'paola' }
    } catch {
      rt.signal?.throwIfAborted()
      notify('Piper non disponibile. Uso la voce di Windows.')
      return {
        audioBase64: await rt.windows(clean, rate),
        mime: 'audio/wav',
        provider: 'windows',
        fallbackFrom: 'paola'
      }
    }
  }
  if (provider === 'windows') {
    return { audioBase64: await rt.windows(clean, rate), mime: 'audio/wav', provider: 'windows' }
  }
  try {
    const res = await tryCloud(provider)
    if (res) return res
    throw Error('Provider non configurato.')
  } catch {
    rt.signal?.throwIfAborted()
    if (!cfg.fallback) throw Error('Sintesi vocale ' + VOICE_PROVIDER_LABEL[provider] + ' non disponibile.')
    fallbackFrom = provider
    notify('Voce ' + VOICE_PROVIDER_LABEL[provider] + ' non disponibile. Uso Piper locale.')
    try {
      return { audioBase64: b64(await rt.paola(clean, rate)), mime: 'audio/wav', provider: 'paola', fallbackFrom }
    } catch {
      rt.signal?.throwIfAborted()
      notify('Piper non disponibile. Uso la voce di Windows.')
      return {
        audioBase64: await rt.windows(clean, rate),
        mime: 'audio/wav',
        provider: 'windows',
        fallbackFrom
      }
    }
  }
}
