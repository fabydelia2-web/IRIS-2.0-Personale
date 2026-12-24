import { piperSpeech } from './piper'
import { normalizeSpeech } from '../shared/speech-text'
import { speak } from './speech'
import { fetchApi } from './online'
import { synthesize, readVoiceConfig, type VoiceConfig, type TtsRuntime, type SecretBox, type VoiceProviderId } from './tts'

export const paola = (text: string, rate: number, signal?: AbortSignal) =>
  piperSpeech(text, rate, undefined, signal)

/**
 * Speak text with the configured voice provider and fallbacks.
 * Keeps the original signature so older callers keep working; `voiceCfg`/`box` enable the
 * multi-provider synthesis (ElevenLabs, OpenAI-compatible, Azure, Google, gateway, local).
 */
export async function narrate(
  text: string,
  rate: number,
  pref: any,
  config: any,
  notify: (message: string) => void,
  voiceCfg?: VoiceConfig,
  box?: SecretBox,
  signal?:AbortSignal
): Promise<string> {
  text = normalizeSpeech(text)
  const cfg = readVoiceConfig(voiceCfg)
  if (!voiceCfg && pref?.narrator && ['paola', 'gateway', 'windows'].includes(pref.narrator)) cfg.provider = pref.narrator
  const runtime: TtsRuntime = {
    signal,
    paola: (s, r) => piperSpeech(s, r, cfg.piper, signal),
    windows: (s, r) => speak(s, r, 'it-IT', signal),
    notify,
    gateway: async (s, r, c) => {
      const b = await fetchApi('free', config.free, '/audio/speech', signal ? AbortSignal.any([signal,AbortSignal.timeout(25000)]) : AbortSignal.timeout(25000), {
        model: pref?.speechModel || 'auto',
        voice: pref?.speechVoice || 'alloy',
        input: s,
        response_format: 'mp3',
        speed: 1 + r * 0.07
      }, true)
      return b
    },
    keyOf: box
      ? async (enc) => {
          try {
            const { result } = await box.decrypt(enc)
            return result
          } catch {
            throw Error('Chiave vocale non leggibile su questo profilo Windows. Inseriscila di nuovo.')
          }
        }
      : undefined
  }
  try {
    const out = await synthesize(text, rate, cfg, runtime)
    return out.audioBase64
  } catch (e: any) {
    // Last resort: never leave the user without voice if Windows SAPI works.
    signal?.throwIfAborted()
    if (cfg.fallback && cfg.provider !== 'windows') {
      try {
        notify('Voce non disponibile. Uso la voce di Windows.')
        return await speak(text, rate,'it-IT',signal)
      } catch {}
    }
    throw Error(String(e?.message || e).slice(0, 220))
  }
}
