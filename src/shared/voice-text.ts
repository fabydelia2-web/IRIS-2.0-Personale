// Normalizzazione della trascrizione vocale italiana e comandi trasversali.
// Modulo condiviso tra main e renderer: nessun import Node/Electron.

type Fix = [RegExp, string | ((...args: any[]) => string)]

const SPEECH_FIXES: Fix[] = [
  [/\bplay\s*list\b/gi, 'playlist'],
  [/\b(playlist)\s+(?:chil|cill|cin|cil|scial|shill|ciill|chill)\b/gi, '$1 chill'],
  [/\b(?:play\s*lis|plai\s*list|playli\s*st)\b/gi, 'playlist'],
  [/\b(?:you\s*tube|yutub|iutub|youtub|you\s*tub|yuo\s*tube)\b/gi, 'YouTube'],
  [/\b(?:spoti\s*fai|spoti\s*fy|spoti\s*fire|spotifai|spotifly|spottify|spotify|spoty\s*fai|spoty)\b/gi, 'Spotify'],
  [/\bopera\s*(?:gx|g\s*x|gi\s*x|ge\s*x|gix|g\s*ics)\b/gi, 'Opera GX'],
  [/\b(apri|avvia|lancia|chiudi)\s+opera\b/gi, '$1 Opera'],
  [/\b(?:sti+m|steem|stiam)\b/gi, 'Steam'],
  [/\b(?:discor|discord|dis\s*cord)\b/gi, 'Discord'],
  [/\b(?:breiv|brav|brave\s+browser)\b/gi, 'Brave'],
  [/\b(?:bamboo|bambù|bambu)\s*(?:studio|studyo)\b/gi, 'Bambu Studio'],
  [/\b(?:calcolatrise|calcolatrici|calcolator|calculator)\b/gi, 'calcolatrice'],
  [/\b(?:impostazzioni|impostazino)\b/gi, 'impostazioni'],
  [/\b(?:terminale|terminal)\s+windows\b/gi, 'terminale'],
  [/\b(?:esplora\s*files?|file\s*explorer|explorer)\b/gi, 'Esplora file'],
  [/\b(?:riprodici|riproducilo|riproduci)\b/gi, 'riproduci'],
  [/\bchi\s+(ora|ore)\s+sono\b/gi, (m, unit) => (m[0] === 'C' ? 'Che' : 'che') + ' ' + unit + ' sono'],
  [/(^|[,.!?]\s*)(?:appri|apry|apre|aprii)\b/gi, '$1apri'],
  [/(^|[,.!?]\s*)(?:avia|avvia|abia|avvìa)\b/gi, '$1avvia'],
  [/\b(?:fai|falla|fallo)\s+partire\b/gi, (m) => m.toLowerCase()],
  [/\b(?:seleziona|scegli)\s+la\s+playlist\b/gi, 'seleziona la playlist']
]

// Correzioni contestuali applicate dopo le sostituzioni fonetiche.
const CONTEXT_FIXES: Fix[] = [
  [/\bplaylist\s+chill\b/gi, 'playlist chill'],
  [/\bapri\s+opera\s+gx\b/gi, 'apri Opera GX'],
  [/\bapri\s+opera\b/gi, 'apri Opera'],
  [/\b(?:apri|avvia|lancia|chiudi)\s+spotify\b/gi, (m) => m.replace(/spotify/i, 'Spotify')],
  [/\b(?:apri|avvia|lancia|chiudi)\s+youtube\b/gi, (m) => m.replace(/youtube/i, 'YouTube')],
  [/\b(?:apri|avvia|lancia|chiudi)\s+steam\b/gi, (m) => m.replace(/steam/i, 'Steam')],
  [/\b(?:apri|avvia|lancia|chiudi)\s+discord\b/gi, (m) => m.replace(/discord/i, 'Discord')],
  [/\b(?:apri|avvia|lancia|chiudi)\s+brave\b/gi, (m) => m.replace(/brave/i, 'Brave')],
  [/\b(?:apri|avvia|lancia|chiudi)\s+bambu\s+studio\b/gi, (m) => m.replace(/bambu\s+studio/i, 'Bambu Studio')]
]

export function correctItalianTranscript(text: string): string {
  let t = String(text ?? '')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!t) return ''
  t = t.replace(/^(?:(?:ehi|hey|ei)\s+)?iris(?:\s*[,;:]?\s*)/i, '').trim()
  for (const [re, rep] of SPEECH_FIXES) t = t.replace(re, rep as any)
  for (const [re, rep] of CONTEXT_FIXES) t = t.replace(re, rep as any)
  // Normalizza gli spazi e la punteggiatura residua.
  t = t
    .replace(/\s+([,;:.!?])/g, '$1')
    .replace(/([,;:])\1+/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim()
  // Forma canonica della parola playlist.
  t = t.replace(/\bplaylist\b/gi, 'playlist')
  return t
}

const AUTONOMY_OFF = [
  /^(?:per favore\s+)?(?:riattiva|ripristina|rimetti|attiva|riaccendi)\s+(?:le\s+)?conferme(?:\s+di\s+sicurezza)?$/,
  /^(?:disattiva|togli|spegni|disabilita|annulla)\s+(?:la\s+)?(?:modalità\s+)?autonomia(?:\s+totale)?$/,
  /^autonomia(?:\s+totale)?\s+(?:off|disattivata|spenta)$/,
  /^(?:voglio|voglio di nuovo|torna a|torna alle)\s+(?:le\s+)?conferme$/,
  /^(?:chiedimi|chiedi)\s+(?:di nuovo\s+)?(?:le\s+)?conferme(?:\s+prima di eseguire)?$/,
  /^(?:basta\s+autonomia|fine\s+autonomia)(?:\s+totale)?$/
]

const AUTONOMY_ON = [
  /^(?:per favore\s+)?(?:attiva|abilita|accendi|metti|attivami)\s+(?:la\s+)?(?:modalità\s+)?autonomia(?:\s+totale)?$/,
  /^autonomia(?:\s+totale)?(?:\s+(?:on|attiva|attivo))?$/,
  /^(?:modalità\s+)?autonomia\s+totale$/,
  /^(?:non\s+chiedermi|non\s+chiedere)\s+(?:più\s+)?(?:nessuna\s+)?(?:autorizzazione|autorizzazioni|conferma|conferme|permesso|permessi)(?:\s+per\s+nulla|\s+mai)?$/,
  /^nessuna\s+(?:conferma|autorizzazione)(?:\s+per\s+nulla)?$/,
  /^(?:zero|niente)\s+(?:conferme|autorizzazioni)$/,
  /^(?:vai|procedi|esegui)\s+senza\s+(?:conferme|autorizzazioni|chiedere)$/,
  /^da\s+ora\s+in\s+poi\s+(?:nessuna\s+conferma|non\s+chiedermi\s+nulla)$/
]

export type AutonomyCommand = 'on' | 'off' | null

/** Riconosce comandi vocali o testuali per l'Autonomia Totale (zero conferme). */
export function detectAutonomyCommand(text: string): AutonomyCommand {
  let t = String(text ?? '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
  if (!t) return null
  t = t.replace(/^(?:(?:ehi|hey|ei)\s+)?iris(?:\s*[,;:]?\s*)/i, '').replace(/[.!?]+$/g, '').trim()
  if (!t) return null
  if (AUTONOMY_OFF.some((re) => re.test(t))) return 'off'
  if (AUTONOMY_ON.some((re) => re.test(t))) return 'on'
  // Frasi naturali che includono l'invito esplicito a non chiedere autorizzazioni.
  if (
    /\bnon\s+chiedermi\s+(?:più\s+)?(?:autorizzazioni?|conferme?|permessi?)(?:\s+per\s+nulla)?\b/.test(t) ||
    /\bnessuna\s+(?:conferma|autorizzazione)\b/.test(t) ||
    /\bsenza\s+(?:conferme|autorizzazioni)\b/.test(t) ||
    /\bzero\s+autorizzazioni\b/.test(t)
  ) {
    if (/\b(?:riattiva|ripristina|torna|chiedi|chiedimi)\b/.test(t)) return 'off'
    return 'on'
  }
  return null
}

export function autonomyReply(active: boolean): string {
  return active
    ? 'Autonomia totale attiva: eseguo le operazioni senza chiedere conferme. Resta sempre disponibile Stop con Esc.'
    : 'Autonomia totale disattivata: le operazioni rischiose richiedono di nuovo conferma.'
}
