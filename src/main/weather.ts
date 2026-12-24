import type { ToolRegistry } from './tools'
export const DEFAULT_CITY = 'San Giovanni Rotondo'

export async function weather(city = '', signal = new AbortController().signal) {
  const get = async (url: string) => {
    const r = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(9000)]), redirect: 'error' })
    if (!r.ok) throw Error('Servizio meteo non raggiungibile.')
    return r.json()
  }
  const geo = await get(
    'https://geocoding-api.open-meteo.com/v1/search?count=1&language=it&name=' +
      encodeURIComponent(city.trim() || DEFAULT_CITY)
  )
  const loc = geo.results?.[0]
  if (!loc?.name || !Number.isFinite(loc.latitude) || !Number.isFinite(loc.longitude))
    throw Error('Località non trovata.')
  const obj = await get(
    'https://api.open-meteo.com/v1/forecast?latitude=' +
      loc.latitude +
      '&longitude=' +
      loc.longitude +
      '&current=temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m&timezone=auto'
  )
  const c = obj.current
  if (
    !c?.time ||
    ![c.temperature_2m, c.relative_humidity_2m, c.wind_speed_10m, c.precipitation].every(Number.isFinite)
  )
    throw Error('Open-Meteo ha restituito dati incompleti.')
  return (
    loc.name +
    ' (' +
    loc.country +
    '), ' +
    c.time.replace('T', ' ') +
    '. Temperatura ' +
    c.temperature_2m +
    ' °C, umidità ' +
    c.relative_humidity_2m +
    '%, vento ' +
    c.wind_speed_10m +
    ' km/h, precipitazioni ' +
    c.precipitation +
    ' mm. Fonte Open-Meteo.'
  )
}

export function registerWeather(registry: ToolRegistry) {
  registry.register({
    name: 'weather',
    description: 'Meteo attuale da Open-Meteo. Senza località usa ' + DEFAULT_CITY + '.',
    category: 'network',
    agent: 'Research Agent',
    timeoutMs: 20000,
    risk: 'read',
    params: { city: { type: 'string', description: 'Solo la località, facoltativa', maxLength: 90 } },
    preview: ({ city }) => ({ servizio: 'Open-Meteo', località: city?.trim() || DEFAULT_CITY }),
    async run({ city }, { signal }) {
      return weather(city, signal)
    }
  })
}
