// Strumenti web reali: ricerca DuckDuckGo HTML con risultati strutturati.
// La rete è usata solo su richiesta esplicita dell'utente o dell'agente di ricerca.
import type { ToolRegistry } from './tools'

export const WEB_LOOKUP_ENDPOINT = 'https://html.duckduckgo.com/html/?q='

export interface WebLookupResult {
  title: string
  url: string
  snippet: string
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  hellip: '…',
  ndash: '–',
  mdash: '—'
}

export function decodeHtmlEntities(value: string): string {
  return String(value || '')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, name) => ENTITIES[String(name).toLowerCase()] ?? m)
}

function stripTags(value: string): string {
  return decodeHtmlEntities(String(value || '').replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim()
}

function targetUrl(href: string): string {
  const raw = decodeHtmlEntities(href)
  try {
    const parsed = new URL(raw, 'https://duckduckgo.com')
    const wrapped = parsed.searchParams.get('uddg')
    if (wrapped) return wrapped
    if (/^https?:/i.test(raw)) return raw
  } catch {}
  if (raw.startsWith('//')) return 'https:' + raw
  return raw
}

export function parseDuckDuckGoHtml(html: string, limit = 5): WebLookupResult[] {
  const source = String(html || '').slice(0, 600000)
  const anchors: Array<{ index: number; href: string; title: string }> = []
  const re = /<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(source)) && anchors.length < 40) {
    const title = stripTags(m[2])
    if (title) anchors.push({ index: m.index, href: m[1], title })
  }
  const out: WebLookupResult[] = []
  const seen = new Set<string>()
  const max = Math.max(1, Math.min(8, Number(limit) || 5))
  for (let i = 0; i < anchors.length && out.length < max; i++) {
    const a = anchors[i]
    const block = source.slice(a.index, anchors[i + 1]?.index ?? a.index + 5000)
    const sn = block.match(/<(?:a|div|span)[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/(?:a|div|span)>/i)
    const snippet = sn ? stripTags(sn[1]) : ''
    const url = targetUrl(a.href)
    if (!/^https?:\/\//i.test(url) || seen.has(url)) continue
    seen.add(url)
    out.push({ title: a.title, url, snippet: snippet.slice(0, 320) })
  }
  return out
}

export function registerWebTools(
  registry: ToolRegistry,
  options: { fetchImpl?: typeof fetch; endpoint?: string } = {}
) {
  const fetchImpl = options.fetchImpl || fetch
  const endpoint = options.endpoint || WEB_LOOKUP_ENDPOINT
  registry.register({
    name: 'web_lookup',
    description:
      'Cerca sul web e restituisce risultati reali (titolo, URL ed estratto) tramite DuckDuckGo HTML, utili per rispondere con fonti esterne.',
    category: 'network',
    agent: 'Research Agent',
    timeoutMs: 20000,
    risk: 'read',
    params: {
      query: { type: 'string', description: 'Testo da cercare sul web', required: true, minLength: 1, maxLength: 300 },
      maxResults: { type: 'number', description: 'Numero massimo di risultati (1-8)', min: 1, max: 8 }
    },
    preview: (args) => ({
      azione: 'Ricerca web reale con risultati strutturati',
      query: String(args.query || '').slice(0, 300),
      fonte: 'DuckDuckGo HTML'
    }),
    async run(args, { signal }) {
      const query = String(args.query || '').trim()
      if (!query) throw Error('Testo di ricerca mancante.')
      const max = Math.max(1, Math.min(8, Number(args.maxResults) || 5))
      const res = await fetchImpl(endpoint + encodeURIComponent(query), {
        method: 'GET',
        signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
        redirect: 'error',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) IRIS/3.1.1',
          Accept: 'text/html'
        }
      })
      if (!res.ok) throw Error('Ricerca web non disponibile (HTTP ' + res.status + ').')
      const html = await res.text()
      const results = parseDuckDuckGoHtml(html, max)
      if (!results.length) throw Error('Nessun risultato web trovato per la ricerca.')
      return { query, source: 'DuckDuckGo HTML', count: results.length, results }
    }
  })
}
