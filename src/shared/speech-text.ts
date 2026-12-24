const spoken: Record<string, string> = {
  API: 'interfaccia di programmazione',
  CPU: 'processore',
  GPU: 'scheda grafica',
  RAM: 'memoria ram',
  VRAM: 'memoria video',
  SSD: 'disco a stato solido',
  TTS: 'sintesi vocale',
  STT: 'riconoscimento vocale',
  AI: 'intelligenza artificiale',
  IA: 'intelligenza artificiale',
  URL: 'indirizzo web',
  HTTP: 'acca ti ti pi',
  HTTPS: 'acca ti ti pi esse',
  JSON: 'gèison',
  SQL: 'esse cu elle',
  HTML: 'acca ti emme elle',
  USB: 'u esse bi',
  RTX: 'erre ti ics',
  GB: 'gigabyte',
  MB: 'megabyte',
  KB: 'kilobyte',
  GHz: 'gigahertz',
  MHz: 'megahertz',
  Hz: 'hertz',
  ms: 'millisecondi'
}
/** Shared by renderer segmentation and the main TTS boundary. Never alters the written answer. */
export function normalizeSpeech(text: string): string {
  return String(text || '')
    .normalize('NFC')
    .replace(/(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:\1|$)/g, ' ')
    .replace(/```[\s\S]*?(?:```|$)/g, ' ')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/[^\s<>]+/gi, 'link')
    .replace(/<\/?(?:p|br|div|span|strong|em|b|i|ul|ol|li|table|tr|td|h[1-6])(?:\s[^>]*)?\s*\/?\s*>/gi, ' ')
    .replace(/[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\u200d\ufe0f\u20e3]/gu, '')
    .replace(/^\s*(?:#{1,6}\s+|>\s*|[-*+]\s+|\d+[.)]\s+)/gm, '')
    .replace(/^\s*\|?\s*:?-{3,}.*$/gm, '')
    .replace(/\bC\+\+/g, 'ci più più')
    .replace(/\bC#/g, 'ci sharp')
    .replace(/(\d)\.(\d)/g, '$1 virgola $2')
    .replace(/(\d)\s*°C\b/g, '$1 gradi Celsius')
    .replace(/(\d)\s*%/g, '$1 per cento')
    .replace(/(\d)\s*€/g, '$1 euro')
    .replace(
      /\b(API|CPU|GPU|RAM|VRAM|SSD|TTS|STT|AI|IA|URL|HTTPS?|JSON|SQL|HTML|USB|RTX|GB|MB|KB|GHz|MHz|Hz|ms)\b/g,
      (s) => spoken[s]
    )
    .replace(/>=|≥/g, ' maggiore o uguale a ')
    .replace(/<=|≤/g, ' minore o uguale a ')
    .replace(/!=|≠/g, ' diverso da ')
    .replace(/=>|→/g, ' quindi ')
    .replace(/>/g, ' maggiore di ')
    .replace(/</g, ' minore di ')
    .replace(/(\d)\s*\+\s*(?=\d)/g, '$1 più ')
    .replace(/(\d)\s*[x×*]\s*(?=\d)/g, '$1 per ')
    .replace(/(\d)\s*\/\s*(?=\d)/g, '$1 diviso ')
    .replace(/=/g, ' uguale a ')
    .replace(/[*#_>`~]/g, '')
    .replace(/\|/g, ', ')
    .replace(/\s+([,;:.!?])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
}
export function speechSegments(text: string, limit = 320): string[] {
  const clean = normalizeSpeech(text),
    sentences: string[] = []
  limit = Math.max(80, Math.min(450, limit))
  for (const { segment } of new Intl.Segmenter('it', {
    granularity: 'sentence'
  }).segment(clean)) {
    let part = segment.trim()
    while (part.length > limit) {
      const head = part.slice(0, limit + 1)
      const pause = Math.max(head.lastIndexOf('; '), head.lastIndexOf(', '), head.lastIndexOf(': '))
      const space = head.lastIndexOf(' ')
      const end = pause >= limit / 3 ? pause + 1 : space >= limit / 3 ? space : limit
      sentences.push(part.slice(0, end).trim())
      part = part.slice(end).trim()
    }
    if (part) sentences.push(part)
  }
  return sentences
}
