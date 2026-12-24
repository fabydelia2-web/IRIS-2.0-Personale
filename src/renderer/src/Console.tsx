import React, { useEffect, useState } from 'react'
import {
  Activity,
  AudioLines,
  Box,
  BrainCircuit,
  ChevronRight,
  Cpu,
  Globe,
  Monitor,
  PanelsTopLeft,
  RefreshCw,
  ScanLine,
  Trash2,
  Wrench,
  Zap
} from 'lucide-react'
import { api, boundedRead } from './services/Iris-voice-ai'

const clock = (at) => new Date(at).toLocaleTimeString('it-IT')
export function RailSignals({ engine, stats }) {
  return (
    <div className="signals">
      {[
        ['Ollama', engine.provider !== 'openai-compatible' && engine.ready],
        ['RTX 5070', stats.gpu != null],
        ['Tray h24', null]
      ].map(([label, on]) => (
        <div
          key={label}
          title={label + ' · ' + (on === null ? 'modalità residente' : on ? 'disponibile' : 'non rilevato')}
        >
          <i className={on === null ? 'resident' : on ? 'lit' : ''} />
          <span>{label}</span>
        </div>
      ))}
    </div>
  )
}
function Feed({ events }) {
  return (
    <div className="eventList">
      {events.map(({ at, text }, i) => (
        <div key={at + '-' + i}>
          <time>{clock(at)}</time>
          {text}
        </div>
      ))}
    </div>
  )
}
function Bar({ name, value, text = undefined }) {
  return (
    <div className="resource">
      <div>
        {name}
        <b>{text ?? (value == null ? '—' : value + '%')}</b>
      </div>
      <div className="track">
        <i style={{ width: (value || 0) + '%' }} />
      </div>
    </div>
  )
}
export function Telemetry({ stats, events, navigate, hidden, busy }) {
  const [screens, setScreens] = useState([])
  const [gpu, setGPU] = useState<any>({})
  const [autoTemp, setAutoTemp] = useState(false)
  const [pending, setPending] = useState(false)
  const [series, setSeries] = useState([])
  useEffect(() => {
    if (stats.cpu != null) setSeries((prev) => [...prev.slice(-29), stats.cpu])
  }, [stats])
  useEffect(() => {
    if (hidden) return
    let alive = true
    const read = () =>
      boundedRead(api('list-monitors'), 'list-monitors')
        .then((rows) => {
          if (alive) setScreens(rows || [])
        })
        .catch(error => {
          console.warn('Schermi non disponibili', error)
          if (alive) setScreens([])
        })
    read()
    const timer = setInterval(read, 15000)
    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [hidden])
  async function temperature() {
    setPending(true)
    try {
      const r = await boundedRead(api('system-stats'), 'system-stats')
      if (!Number.isFinite(r.temperature)) throw Error('Temperatura GPU non disponibile')
      setGPU({ temperature: r.temperature, at: r.at })
    } catch (error) {
      console.warn('Temperatura non disponibile', error)
      setGPU({ at: Date.now() })
    } finally {
      setPending(false)
    }
  }
  useEffect(() => {
    if (!autoTemp || hidden || pending || busy) return
    const timer = setTimeout(temperature, 60000)
    return () => clearTimeout(timer)
  }, [autoTemp, hidden, pending, busy])
  return (
    <aside className="telemetry">
      <h2>
        <Activity />
        Telemetria{' '}
        <small>
          <i className={stats.cpu != null ? 'lit' : ''} />
          {stats.cpu != null ? 'LIVE' : 'ATTESA'}
        </small>
      </h2>
      <div className="gpuPanel">
        <h3>
          <Cpu />
          {stats.gpuName || 'RTX 5070'}
        </h3>
        <div className="gpuLine">
          <div className="dial">
            <svg viewBox="0 0 100 100">
              <circle cx="50" cy="50" r="44" pathLength="100" strokeDasharray="78 100" />
              <circle
                cx="50"
                cy="50"
                r="44"
                pathLength="100"
                strokeDasharray={(stats.gpu || 0) * 0.78 + ' 100'}
              />
            </svg>
            <b>
              {stats.gpu ?? '—'}
              <sup>%</sup>
            </b>
            <small>GPU</small>
          </div>
          <div className="grow">
            <button
              className="thermal"
              disabled={pending || busy}
              title="Leggi la temperatura dalla telemetria di sistema"
              onClick={temperature}
            >
              <RefreshCw className={pending ? 'spin' : ''} />
              {gpu.temperature != null
                ? gpu.temperature + ' °C'
                : pending
                  ? 'Lettura…'
                  : gpu.at
                    ? 'N/D · °C'
                    : 'Leggi °C'}
            </button>
            <small>{gpu.at ? clock(gpu.at) : 'Temperatura'}</small>
            <button
              className="thermalToggle"
              disabled={pending || busy}
              aria-pressed={autoTemp}
              title="Aggiorna ogni minuto mentre la finestra è visibile"
              onClick={() => {
                if (!autoTemp) temperature()
                setAutoTemp(!autoTemp)
              }}
            >
              {autoTemp ? 'Ferma · 60 s' : 'Auto · 60 s'}
            </button>
          </div>
        </div>
        <Bar
          name="VRAM"
          value={stats.vram}
          text={
            stats.vramUsedGB == null
              ? '— GB'
              : stats.vramUsedGB + ' / ' + Math.round(stats.vramTotalGB) + ' GB'
          }
        />
      </div>
      <section>
        <h3>Risorse di sistema</h3>
        <Bar name="CPU" value={stats.cpu} />
        <Bar name="RAM" value={stats.ram} />
        {series.length > 1 && (
          <svg className="trace" viewBox="0 0 240 30" preserveAspectRatio="none" aria-label="Cronologia CPU">
            <polyline
              fill="none"
              stroke="currentColor"
              points={series
                .map((v, i) => [(240 * i) / (series.length - 1), 29 - v * 0.28].join(','))
                .join(' ')}
            />
          </svg>
        )}
      </section>
      <section>
        <h3>Dispositivi</h3>
        {Array.from({ length: Math.max(2, screens.length) }, (_, i) => (
          <div className="device" key={i}>
            <Monitor />
            <span>
              {screens[i]?.name || (i ? 'Monitor 2' : 'Odyssey G5')}
              <small>{screens[i]?.size || 'Non rilevato'}</small>
            </span>
            <i className={screens[i] ? 'lit' : ''} />
          </div>
        ))}
        <button className="device" onClick={() => navigate('print3d')}>
          <Box />
          <span>
            Bambu Lab A1 Combo<small>Profilo CAD · AMS Lite</small>
          </span>
          <ChevronRight />
        </button>
      </section>
      <section>
        <button className="heartbeat" onClick={() => navigate('nerves')}>
          <Activity />
          Heartbeat / Watcher <ChevronRight />
        </button>
        <Feed events={events.slice(0, 4)} />
      </section>
    </aside>
  )
}
const senses = [
  ['Finestre', 'os_window_control', PanelsTopLeft],
  ['UIA Background', 'os_ui_inspect', ScanLine],
  ['Audio Mixer', 'os_audio_mixer', AudioLines],
  ['Browser Headless', 'bg_browse', Globe],
  ['Cestino', 'os_recycle_bin', Trash2]
] as const
const ruleLabels = {
  file: 'File',
  process: 'Processo',
  network: 'Rete',
  resource: 'Risorse',
  schedule: 'Pianificazione',
  notify: 'Notifica',
  shutdown: 'Spegnimento',
  restart: 'Riavvio',
  lock: 'Blocco',
  sleep: 'Sospensione'
}
export function Nerves({ events }) {
  const [tools, setTools] = useState([])
  const [rules, setRules] = useState(null)
  const [message, setMessage] = useState('Lettura…')
  async function load() {
    try {
      setTools(await api('tools-list'))
      const r = await api('tool-run', 'os_watch_rule', { action: 'list' })
      if (!Array.isArray(r.result)) throw Error()
      setRules(r.result)
      setMessage('Nessuna regola configurata.')
    } catch {
      setRules(null)
      setMessage('Regole non disponibili.')
    }
  }
  useEffect(() => {
    load()
  }, [])
  return (
    <section className="page nerves">
      <div className="heading">
        <div>
          <h1>Sistema nervoso</h1>
          <p>Strumenti registrati e regole residenti sul PC.</p>
        </div>
        <button className="secondary" onClick={load}>
          <RefreshCw />
          Aggiorna
        </button>
      </div>
      <div className="senseMap">
        <BrainCircuit />
        {senses.map(([name, key, Icon]) => {
          const on = tools.some((t) => t.name === key)
          return (
            <div key={key}>
              <Icon />
              {name}
              <small>
                <i className={on ? 'lit' : ''} />
                {on ? 'Disponibile' : 'Non rilevato'}
              </small>
            </div>
          )
        })}
      </div>
      <h2>Watcher h24</h2>
      <div className="rules">
        {rules?.length
          ? rules.map((r) => (
              <article className="sheet" key={r.id}>
                <Zap />
                <strong>
                  {ruleLabels[r.kind] || r.kind} · {ruleLabels[r.effect] || r.effect}
                </strong>
                <p>
                  {[
                    r.process,
                    r.folder,
                    r.extensions,
                    r.destination,
                    r.metric,
                    r.threshold,
                    r.time,
                    r.seconds && r.seconds + ' s',
                    r.message
                  ]
                    .filter((v) => v != null)
                    .join(' · ')}
                </p>
                {r.next && <time>{new Date(r.next).toLocaleString('it-IT')}</time>}
              </article>
            ))
          : message}
      </div>
      <h2>Eventi della sessione</h2>
      <Feed events={events} />
    </section>
  )
}
export function Timeline() {
  const [facts, set] = useState([])
  const [msg, note] = useState('Lettura…')
  useEffect(() => {
    api('tool-run', 'memory_manage', { action: 'list' })
      .then((r) => {
        if (!r.result?.verified) throw Error()
        set(r.result.facts.sort((a, b) => b.last - a.last))
        note('Nessun ricordo appreso.')
      })
      .catch(() => note('Memoria viva non disponibile.'))
  }, [])
  return (
    <details className="sheet timeline" open>
      <summary>
        Memoria viva · {facts.length} <small>Archivio locale condiviso</small>
      </summary>
      <div>
        {facts.length
          ? facts.map((f) => (
              <article key={f.id}>
                <time>
                  {new Date(f.last).toLocaleString('it-IT')} · {f.kind} × {f.uses}
                </time>
                <p>{f.text}</p>
              </article>
            ))
          : msg}
      </div>
    </details>
  )
}
export function Actions({ ops }) {
  return ops?.length ? (
    <div title="Registro locale durante la richiesta · può includere attività parallele">
      {ops.map((op, i) => {
        const ok = op.status === 'ok'
        const retry = ok && ops.slice(0, i).some((x) => x.tool === op.tool && x.status === 'error')
        const badge = retry
          ? 'ADATTATO ↻'
          : op.verified === true
            ? 'VERIFICATO ✓'
            : ok
              ? 'COMPLETATO'
              : op.status
        return (
          <details key={op.id} className="actionCard">
            <summary>
              <Wrench />
              {op.tool}
              <b className={ok ? 'success' : ''}>{badge}</b>
            </summary>
            {clock(op.startedAt)} · {op.durationMs} ms · {op.source} {op.error}
          </details>
        )
      })}
    </div>
  ) : null
}
