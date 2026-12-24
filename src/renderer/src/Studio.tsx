import React, { useEffect, useRef, useState } from 'react'
import {
  Monitor,
  FolderOpen,
  Bot,
  Play,
  Square,
  FolderSearch,
  LoaderCircle,
  Pause,
  RotateCcw,
  Check,
  X,
  Eye,
  EyeOff,
  ListOrdered,
  Sparkles,
  ShieldAlert
} from 'lucide-react'
import { api, clean } from './services/Iris-voice-ai'
import './studio.css'

const PRIORITY_LABEL = ['Alta', 'Normale', 'Bassa']
const STATE_CLASS: Record<string, string> = {
  running: 'ok',
  completed: 'ok',
  queued: 'quiet',
  paused: 'quiet',
  error: 'bad',
  cancelled: 'bad',
  interrupted: 'bad'
}

export function useStudio(toast, hooks) {
  const [live, set] = useState<any>(),
    [tasks, update] = useState<any[]>([]),
    [displays, options] = useState([])
  const generation = useRef(0)
  const seen = useRef<Set<string> | null>(null)
  function stopLive() {
    generation.current++
    hooks.screen?.stream.getTracks().forEach((t) => t.stop())
    if (hooks.screen) hooks.screen.video.srcObject = null
    hooks.screen = null
    set(null)
  }
  async function startLive(id) {
    stopLive()
    const key = generation.current
    let stream
    try {
      await api('live-select', id)
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 6, max: 10 }, width: { ideal: 1600 } },
        audio: false
      })
      const video = document.createElement('video')
      video.muted = true
      video.srcObject = stream
      await video.play()
      if (key !== generation.current) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      stream.getVideoTracks()[0].onended = () => {
        if (key === generation.current) stopLive()
      }
      const current = { stream, video, id }
      hooks.screen = current
      set(current)
      toast('Schermo in diretta. Le domande con lo schermo usano Qwen sul PC.')
    } catch (e) {
      stream?.getTracks().forEach((t) => t.stop())
      toast('Condivisione non attiva. ' + clean(e))
    }
  }
  useEffect(() => {
    api('list-monitors').then(options).catch(e=>toast(clean(e)))
    const apply = (jobs) => {
      const list = Array.isArray(jobs) ? jobs : []
      if (seen.current === null) {
        // Existing tasks at load time are not announced again.
        seen.current = new Set(list.filter((t) => t.finishedAt).map((t) => t.id))
      } else {
        for (const t of list) {
          if (!t.finishedAt || seen.current.has(t.id)) continue
          seen.current.add(t.id)
          if (t.state === 'completed') toast('Agente · ' + t.role + ' ha completato: ' + String(t.prompt).slice(0, 70))
          else if (t.state === 'error') toast('Agente · errore: ' + String(t.error || t.prompt).slice(0, 90))
          else if (t.state === 'cancelled') toast('Agente · attività annullata.')
        }
      }
      update(list)
    }
    api('jobs').then(apply)
    const unsub = window.iris.subscribe((m) => {
      if (m.type === 'notice') toast(m.message)
      if (m.type === 'jobs') apply(m.jobs)
    })
    return () => {
      unsub()
      stopLive()
    }
  }, [])
  return { live, startLive, stopLive, tasks, displays, setTasks: update }
}

export function liveFrame(screen) {
  const v = screen.video
  if (!v.videoWidth || v.readyState < 2 || screen.stream.getVideoTracks()[0].readyState !== 'live')
    throw Error('Lo schermo non è disponibile. Riattiva la diretta.')
  const c = document.createElement('canvas'),
    s = Math.min(1, 1500 / Math.max(v.videoWidth, v.videoHeight))
  c.width = Math.round(v.videoWidth * s)
  c.height = Math.round(v.videoHeight * s)
  c.getContext('2d').drawImage(v, 0, 0, c.width, c.height)
  return { name: 'Schermo in diretta', image: c.toDataURL('image/jpeg', 0.84).split(',')[1] }
}

export function Studio({ studio, toast, goHome, vision, setVisionMode }) {
  const { live, startLive, stopLive, tasks, displays, setTasks } = studio
  const video = useRef<any>(null)
  const [id, select] = useState(live?.id || ''),
    [kind, choose] = useState('write'),
    [role, setRole] = useState('File Agent'),
    [roles, setRoles] = useState<any[]>([]),
    [text, type] = useState(''),
    [priority, setPriority] = useState(1),
    [busy, wait] = useState(false)
  const [routing, setRouting] = useState<any>()
  const roleId = roles.find(r => r.name===role)?.id
  useEffect(()=>{api('agent-models').then(setRouting).catch(e=>toast(clean(e)))},[])
  const [visionTargets, setVisionTargets] = useState<any[]>([])
  useEffect(()=>{api('vision-targets').then(setVisionTargets).catch(e=>toast(clean(e)))},[])
  useEffect(() => {
    if (video.current && live) video.current.srcObject = live.stream
  }, [live])
  useEffect(() => {
    api('agents-roles')
      .then((r) => setRoles(Array.isArray(r) ? r : []))
      .catch(e=>toast(clean(e)))
  }, [])
  async function run(fn, ok?) {
    wait(true)
    try {
      const r = await fn()
      if (Array.isArray(r)) setTasks(r)
      if (ok) toast(ok)
      return r
    } catch (e) {
      toast(clean(e))
      return null
    } finally {
      wait(false)
    }
  }
  async function launch() {
    if (!text.trim() || busy) return
    wait(true)
    try {
      if (kind === 'write') {
        const r = await api('task-add', { kind: 'write', role, prompt: text, priority })
        if (r?.id) type('')
        toast('Agente avviato: ' + role + '. Puoi continuare a usare la chat.')
        return
      }
      if (kind === 'orchestrate') {
        const res = await api('task-orchestrate', { prompt: text, priority })
        if (res?.tasks) setTasks(res.tasks)
        type('')
        toast(
          res?.planned
            ? 'Attività pianificate · ' + res.createdIds.length + (res.verificationId ? ' con verifica finale.' : '.')
            : 'Pianificazione non disponibile: attività affidata a un solo agente.'
        )
        return
      }
      if (await api('job-start', { kind, prompt: text })) {
        type('')
        toast('Agente avviato. Puoi usare la chat.')
      }
    } catch (e) {
      toast(clean(e))
    } finally {
      wait(false)
    }
  }
  const act = (name: string, task: any, extra: any[] = []) =>
    run(() => api(name, task.id, ...extra)).then((r) => {
      if (name === 'task-stop-all') return r
      return r
    })
  const running = tasks.filter((t) => t.state === 'running' || t.running).length
  const v = vision || { running: false, active: false, private: false, reason: '', window: {}, scans: 0, skipped: 0 }
  return (
    <section className="page">
      <div className="heading">
        <div>
          <h1>Agenti e schermo</h1>
          <p>Area di lavoro C:\ · più agenti locali in parallelo alla chat, con pianificazione, verifica e autorizzazioni.</p>
        </div>
        <button className="secondary" onClick={goHome}>
          Torna alla chat
        </button>
      </div>
      <div className="split preferences studio">
        <div className="stack">
          <div className="sheet settingsform">
            <h2>
              <Monitor />
              Schermo in diretta
            </h2>
            {!live ? (
              <>
                <select aria-label="Schermo in diretta" value={id || displays[0]?.id || ''} onChange={(e) => select(e.target.value)}>
                  {displays.map((m) => (
                    <option value={m.id} key={m.id}>
                      {m.name} · {m.size}
                    </option>
                  ))}
                </select>
                <button className="secondary" disabled={!displays.length} onClick={() => startLive(id || displays[0].id)}>
                  <Monitor />
                  Avvia diretta
                </button>
              </>
            ) : (
              <>
                <video muted autoPlay ref={video} className="livepreview" />
                <button className="danger" onClick={stopLive}>
                  <Square />
                  Ferma diretta
                </button>
              </>
            )}
            <p className="quiet">
              Con la diretta attiva IRIS vede il monitor selezionato. Per ogni domanda usa l’immagine corrente sul PC, senza
              registrare. I comandi diretti e gli allegati hanno precedenza. Sposta o riduci IRIS per mostrare ciò che ti
              interessa.
            </p>
          </div>
          <div className="sheet settingsform visionpanel">
            <h2>
              {v.running ? <Eye /> : <EyeOff />}
              Visione automatica
            </h2>
            <p className="quiet">
              Osservazione periodica dello schermo sul PC: cattura leggera, OCR di Windows solo quando l’immagine cambia,
              comprensione del testo con il modello locale. Nessuna immagine viene inviata a servizi esterni. Finestre private,
              password manager, home banking e IRIS stesso vengono saltati.
            </p>
            <div className="inline">
              <label>Schermo o finestra osservata <select aria-label="Schermo o finestra osservata" value={v.targetId||''} onChange={async e=>{const t=visionTargets.find(x=>x.id===e.target.value);try{await api('vision-target',e.target.value,t?.name||'')}catch(err){toast(clean(err))}}}><option value="">Monitor principale</option>{visionTargets.map(t=><option key={t.id} value={t.id}>{t.type==='window'?'Finestra: ':'Schermo: '}{t.name}</option>)}</select></label>
              <button className={v.running ? 'danger' : 'primary'} disabled={busy} onClick={() => setVisionMode(!v.running)}>
                {v.running ? <EyeOff /> : <Eye />}
                {v.running ? 'Disattiva visione' : 'Attiva visione automatica'}
              </button>
              <span className={'pill ' + (v.running ? (v.active ? 'ok' : 'quiet') : 'quiet')}>
                {v.running ? (v.active ? 'Osservazione attiva' : v.private ? 'Contesto privato' : 'In attesa') : 'Spenta'}
              </span>
            </div>
            {v.running && (
              <div className="work cardrow">
                <p className="quiet">
                  {v.window?.title || v.window?.process ? (
                    <>
                      Finestra: <b>{v.window.title || v.window.process}</b>
                    </>
                  ) : (
                    'Nessuna finestra osservata.'
                  )}
                </p>
                <p className="quiet">{v.reason}</p>
                <p className="quiet">
              Analisi OCR + visiva locale: {v.scans} · Cicli saltati: {v.skipped} · intervallo {Math.round((v.intervalMs||3500)/1000)} s
                </p>
            {v.visualSummary&&<p><b>Elementi visivi:</b> {v.visualSummary}</p>}
                {v.lastText && (
                  <details>
                    <summary>Testo riconosciuto sullo schermo</summary>
                    <pre>{v.lastText.slice(0, 1800)}</pre>
                  </details>
                )}
              </div>
            )}
          </div>
          <div className="sheet settingsform">
            <h2>
              <Bot />
              Nuovo agente
            </h2>
            <label>
              Tipo di attività
              <select aria-label="Tipo di agente" value={kind} onChange={(e) => choose(e.target.value)}>
                <option value="write">Scrittura · un agente specializzato crea un documento</option>
                <option value="orchestrate">Obiettivo complesso · pianificazione e più agenti</option>
                <option value="scan">Ricerca · trova e raggruppa file</option>
                <option value="review">Analisi · esamina un documento</option>
              </select>
            </label>
            {kind === 'write' && (
              <label>
                Agente
                <select aria-label="Ruolo agente" value={role} onChange={(e) => setRole(e.target.value)}>
                  {(roles.length ? roles : [{ name: 'File Agent', description: '' }]).map((r) => (
                    <option key={r.name} value={r.name} title={r.description}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {kind==='write' && routing && roleId && <label>
              Modello per questo ruolo
              <select aria-label="Modello agente" value={routing.options.includes(routing.choices[roleId]) ? routing.choices[roleId] : ''}
                onChange={async e=>{try {setRouting(await api('agent-models',roleId,e.target.value))} catch(error){toast(clean(error))}}}>
                <option value="">Automatico · {routing.resolved[roleId]}</option>
                {routing.options.map(id=><option key={id} value={id}>{id}</option>)}
              </select>
            </label>}
            <label>
              Priorità
              <select aria-label="Priorità attività" value={priority} onChange={(e) => setPriority(Number(e.target.value))}>
                <option value={0}>Alta</option>
                <option value={1}>Normale</option>
                <option value={2}>Bassa</option>
              </select>
            </label>
            <textarea
              aria-label="Compito"
              placeholder={
                kind === 'scan'
                  ? 'Nome o parte del nome'
                  : kind === 'review'
                    ? 'Riassumi il documento che sceglierò'
                    : kind === 'orchestrate'
                      ? 'Esempio: confronta i tre documenti nella cartella e prepara un riepilogo con punti d’azione'
                      : 'Ad esempio, prepara un piano di studio in tre giorni'
              }
              maxLength={3200}
              value={text}
              onChange={(e) => type(e.target.value)}
            />
            <button className="primary" onClick={launch} disabled={busy || !text.trim()}>
              {kind === 'orchestrate' ? <Sparkles /> : <Play />}
              {kind === 'orchestrate' ? 'Pianifica e avvia' : 'Avvia agente'}
            </button>
            <p className="quiet">
              {kind === 'orchestrate'
                ? 'Il Planning Agent locale scompone l’obiettivo in 1-3 attività indipendenti; al termine un Verification Agent controlla i risultati e scrive l’esito.'
                : kind === 'write'
                  ? 'L’agente elabora con Qwen sul PC e salva un Markdown distinto in C:\\IRIS\\Attivita. Fino a tre attività simultanee (quattro in modalità Prestazioni).'
                  : kind === 'scan' ? 'Ricerca automatica per nome su C:\\' : 'Scegli il documento da esaminare.'}
            </p>
          </div>
        </div>
        <div className="stack">
          <div className="sheet settingsform">
            <h2>
              <FolderSearch />
              Attività · {running} in corso
            </h2>
            <div className="inline">
              <button className="secondary" onClick={() => run(()=>api('job-folder'))}>
                <FolderOpen />
                C:\IRIS\Attivita
              </button>
              <button
                className="danger"
                disabled={!tasks.some((t) => ['queued', 'running', 'paused'].includes(t.state))}
                onClick={() =>
                  run(
                    async () => { const r=await api('task-stop-all'); setTasks(r.tasks); return r },
                    'Tutte le attività sono state fermate.'
                  ).then((r) => {
                    if (r?.tasks) setTasks(r.tasks)
                  })
                }
              >
                <Square />
                Ferma tutte
              </button>
            </div>
            <p className="quiet">
              Coda persistente: al riavvio le attività incomplete risultano interrotte. Usa Riprova per riavviarle. Ordine per priorità, poi per arrivo.
            </p>
          </div>
          {!tasks.length && <div className="sheet settingsform quiet">Nessuna attività. Avvia un agente dal pannello a sinistra.</div>}
          {tasks.map((t) => {
            const state = t.state || (t.running ? 'running' : t.result ? 'completed' : 'queued')
            const done = state === 'completed'
            return (
              <div key={t.id} className="taskrow">
                <div className="row">
                  <b className="grow">{String(t.prompt || '').slice(0, 140)}</b>
                  {state === 'running' && <LoaderCircle className="spin" />}
                  <span className={'pill ' + (STATE_CLASS[state] || 'quiet')}>{t.status || state}</span>
                </div>
                <div className="meta">
                  <span className="pill quiet">{t.role}</span>
                  <span className="pill quiet">Priorità {PRIORITY_LABEL[t.priority ?? 1]}</span>
                  {t.dependsOn?.length > 0 && <span className="pill quiet">{t.dependsOn.length} dipendenze</span>}
                  {t.pendingApproval && (
                    <span className="pill bad">
                      <ShieldAlert />
                      In attesa di autorizzazione
                    </span>
                  )}
                </div>
                <p className="quiet">{t.progress}</p>
                {t.startedAt && t.finishedAt && <small className="quiet">
                  Durata {Math.max(0, (t.finishedAt - t.startedAt) / 1000).toFixed(1)} s
                </small>}
                {t.dependsOn?.length > 0 && <p className="quiet">
                  Dipende da {t.dependsOn.map(id => tasks.find(x => x.id === id)?.role || id).join(', ')}
                </p>}
                {t.resultMeta?.evidence?.some(e => e.source.startsWith('ToolGateway: ')) &&
                  <p className="quiet">Strumenti usati · {[...new Set(t.resultMeta.evidence
                    .filter(e => e.source.startsWith('ToolGateway: ')).map(e => e.source.slice(13)))].join(', ')}</p>}
                {t.pendingApproval && (
                  <div className="actions">
                    <button className="primary" disabled={busy} onClick={() => act('task-approve', t)}>
                      <Check />
                      Autorizza
                    </button>
                    <button className="secondary" disabled={busy} onClick={() => act('task-reject', t)}>
                      <X />
                      Rifiuta
                    </button>
                  </div>
                )}
                <div className="actions">
                  {state === 'running' && (
                    <>
                      <button className="secondary" disabled={busy} onClick={() => act('task-pause', t)}>
                        <Pause />
                        Pausa
                      </button>
                      <button className="secondary" disabled={busy} onClick={() => act('task-cancel', t)}>
                        <Square />
                        Annulla
                      </button>
                    </>
                  )}
                  {state === 'queued' && (
                    <>
                      <button className="secondary" disabled={busy} onClick={() => act('task-pause', t)}>
                        <Pause />
                        Metti in pausa
                      </button>
                      <button className="secondary" disabled={busy} onClick={() => act('task-cancel', t)}>
                        <Square />
                        Annulla
                      </button>
                    </>
                  )}
                  {state === 'paused' && !t.pendingApproval && (
                    <>
                      <button className="secondary" disabled={busy} onClick={() => act('task-resume', t)}>
                        <Play />
                        Riprendi
                      </button>
                      <button className="secondary" disabled={busy} onClick={() => act('task-cancel', t)}>
                        <Square />
                        Annulla
                      </button>
                    </>
                  )}
                  {(state === 'error' || state === 'cancelled' || state === 'interrupted' || state === 'completed') && (
                    <button className="secondary" disabled={busy} onClick={() => act('task-retry', t)}>
                      <RotateCcw />
                      Riprova
                    </button>
                  )}
                  {state !== 'completed' && !['cancelled'].includes(state) && (
                    <label className="row prio">
                      <ListOrdered />
                      <select
                        aria-label="Cambia priorità"
                        value={t.priority ?? 1}
                        disabled={busy}
                        onChange={(e) => act('task-priority', t, [Number(e.target.value)])}
                      >
                        <option value={0}>Alta</option>
                        <option value={1}>Normale</option>
                        <option value={2}>Bassa</option>
                      </select>
                    </label>
                  )}
                </div>
                {t.error && <p className="quiet">Errore: {t.error}</p>}
                {done && t.result && (
                  <details>
                    <summary>Leggi il risultato</summary>
                    {Array.isArray(t.resultMeta?.evidence) && t.resultMeta.evidence.length > 0 && (
                      <div className="quiet" aria-label="Provenienza delle informazioni">
                        {(['known', 'inferred', 'verified'] as const).map((kind) => {
                          const items = t.resultMeta.evidence.filter((item) => item.kind === kind)
                          if (!items.length) return null
                          const label = kind === 'known' ? 'Fatti conosciuti' : kind === 'inferred' ? 'Deduzioni' : 'Verifiche eseguite'
                          return <p key={kind}><strong>{label}:</strong> {items.map((item) => `${item.statement} (fonte: ${item.source})`).join(' · ')}</p>
                        })}
                      </div>
                    )}
                    <pre>{t.result}</pre>
                  </details>
                )}
                {t.output && (
                  <button className="secondary" onClick={() => api('job-open', t.id)}>
                    <FolderOpen />
                    Mostra file
                  </button>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
