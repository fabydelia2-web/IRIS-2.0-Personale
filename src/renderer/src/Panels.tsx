import {Timeline} from './Console'
import React, { useEffect, useState } from 'react'
import {
  RefreshCw,
  Plus,
  Trash2,
  FolderOpen,
  Save,
  BookOpen,
  Play,
  Brain,
  Search,
  Check,
  X,
  Timer,
  Orbit,
  Smartphone,
  CloudSun,
  Activity,
  Monitor,
  FileSearch,
  Globe2,
  Camera,
  MapPinned,
  Mic,
  Settings2,
  Sparkles,
  AudioLines,
  Volume2,
  ArrowRight,
  NotebookPen,
  Blocks
} from 'lucide-react'
import { left, when } from './services/agenda'
import { api, apps, clean } from './services/Iris-voice-ai'
import { saveCoreMemory } from './services/iris-ai-brain'
import { VoiceProviders } from './Advanced'

export function Toggle({ on, change, label }) {
  return (
    <button
      type="button"
      className={'toggle ' + (on ? 'enabled' : '')}
      role="switch"
      aria-label={label}
      aria-checked={on}
      onClick={() => change(!on)}
    >
      <i />
    </button>
  )
}
function Page({ title, description, children, tools = undefined }) {
  return (
    <section className="page">
      <div className="heading">
        <div>
          <h1>{title}</h1>
          <p>{description}</p>
        </div>
        {tools}
      </div>
      {children}
    </section>
  )
}
function Empty({ icon: Icon, children }) {
  return (
    <div className="empty">
      <Icon size={28} />
      {children}
    </div>
  )
}
export function Notes({ notes, reload, ask, toast }) {
  const blank = { title: '', content: '' }
  const [draft, set] = useState<any>(notes[0] || blank),
    [q, search] = useState(''),
    [dirty, mark] = useState(false)
  useEffect(() => {
    if (!dirty && !draft.filename && notes.length && !draft.title && !draft.content) set(notes[0])
  }, [notes])
  const select = (x) => {
    const run = () => {
      set(x)
      mark(false)
    }
    dirty ? ask('Scartare le modifiche a questa nota?', run) : run()
  }
  async function save() {
    const { filename, title, content } = draft
    if (!content.trim() && !title.trim()) return
    const r = await api('save-note', {
      filename,
      title: title || content.split('\n')[0].slice(0, 55),
      content
    })
    const snap = await reload()
    set(snap.notes.find((x) => x.filename === r.filename) || blank)
    mark(false)
    toast('Nota salvata')
  }
  return (
    <Page
      title="Note"
      description="I tuoi appunti, salvati su questo PC in formato Markdown."
      tools={
        <div className="inline">
          <button className="secondary" onClick={() => api('open-folder')}>
            <FolderOpen />
            Cartella
          </button>
          <button className="primary" onClick={() => select(blank)}>
            <Plus />
            Nuova nota
          </button>
        </div>
      }
    >
      <div className="notebook">
        <div className="sheet noteslist">
          <label className="filter">
            <Search />
            <input placeholder="Cerca nelle note" value={q} onChange={(e) => search(e.target.value)} />
          </label>
          <div>
            {notes
              .filter((x) => (x.title + ' ' + x.content).toLowerCase().includes(q.toLowerCase()))
              .map((x) => (
                <button
                  key={x.filename}
                  className={draft.filename === x.filename ? 'selected' : ''}
                  onClick={() => select(x)}
                >
                  <b>{x.title}</b>
                  <span>{x.content.slice(0, 60) || 'Nota vuota'}</span>
                  <small>{new Date(x.createdAt).toLocaleString('it-IT')}</small>
                </button>
              ))}
          </div>
          {!notes.length && <Empty icon={BookOpen}>Ancora nessuna nota</Empty>}
        </div>
        <div className="sheet editor">
          <input
            maxLength={120}
            value={draft.title}
            placeholder="Titolo"
            onChange={(e) => {
              set({ ...draft, title: e.target.value })
              mark(true)
            }}
          />
          <textarea
            placeholder="Scrivi un appunto…"
            maxLength={100000}
            value={draft.content}
            onChange={(e) => {
              set({ ...draft, content: e.target.value })
              mark(true)
            }}
          />
          <div className="inline">
            {draft.filename && (
              <button
                className="danger"
                onClick={() =>
                  ask('Spostare la nota nel Cestino?', async () => {
                    await api('delete-note', draft.filename)
                    const r = await reload()
                    set(r.notes[0] || blank)
                    mark(false)
                  })
                }
              >
                <Trash2 />
                Cestino
              </button>
            )}
            <span className="grow quiet">{dirty ? 'Modifiche da salvare' : ''}</span>
            <button
              className="primary"
              disabled={!dirty}
              onClick={() => save().catch((e) => toast(clean(e)))}
            >
              <Save />
              Salva nota
            </button>
          </div>
        </div>
      </div>
    </Page>
  )
}
function initialDate() {
  const d = new Date(Date.now() + 3600000)
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}
export function Agenda({ agenda, time, timers, toast, ask }) {
  const [title, type] = useState(''),
    [date, setDate] = useState(initialDate),
    [saving, save] = useState(false)
  const due = timers.filter((t) => t.end <= time)
  async function run(action) {
    save(true)
    try {
      await agenda(action)
      return true
    } catch (e) {
      toast(clean(e))
      return false
    } finally {
      save(false)
    }
  }
  return (
    <Page
      title="Agenda"
      description="Per ricevere gli avvisi in orario, lascia IRIS aperta anche ridotta a icona."
    >
      <div className="split preferences">
        <div className="stack">
          <form
            className="sheet settingsform"
            onSubmit={async (e) => {
              e.preventDefault()
              if (!title.trim() || saving) return
              if (await run({ op: 'add', end: new Date(date).getTime(), text: title.trim() })) {
                type('')
                setDate(initialDate())
                toast('Promemoria salvato')
              }
            }}
          >
            <h2>
              <NotebookPen />
              Nuovo promemoria
            </h2>
            <label>
              Cosa devo ricordarti?
              <input
                placeholder="Ad esempio, prendere i libri"
                maxLength={220}
                value={title}
                onChange={(e) => type(e.target.value)}
              />
            </label>
            <label>
              Data e ora locale
              <input
                type="datetime-local"
                value={date}
                required
                onChange={(e) => setDate(e.target.value)}
              />
            </label>
            <button className="primary" disabled={saving || !title.trim() || !date}>
              <Plus />
              Aggiungi promemoria
            </button>
            <p className="quiet">Puoi anche dire «Ricordami tra venti minuti di fare una pausa».</p>
          </form>
          <div className="sheet settingsform">
            <h2>
              <Timer />
              Timer rapido
            </h2>
            <div className="inline">
              {[5, 10, 15, 25, 45].map((m) => (
                <button
                  key={m}
                  className="secondary"
                  disabled={saving}
                  onClick={() => run({ op: 'add', end: Date.now() + m * 60000 })}
                >
                  {m} min
                </button>
              ))}
            </div>
            <p className="quiet">Gli avvisi scaduti a programma chiuso compaiono alla riapertura.</p>
          </div>
        </div>
        <div className="stack plan">
          <h2>
            {due.length ? 'Da controllare e in programma' : 'In programma'} · {timers.length}
          </h2>
          {timers.map((t) => {
            const done = time >= t.end
            return (
              <div key={t.id} className={'sheet settingsform event ' + (done ? 'over' : '')}>
                <div className="row">
                  <b className="grow">{t.text || 'Timer'}</b>
                  <small>{done ? 'Scaduto' : t.text ? 'In programma' : left(t.end, time)}</small>
                </div>
                <div className="row">
                  <p className="grow quiet">{when(t.end)}</p>
                  {done && (
                    <button
                      className="secondary"
                      disabled={saving}
                      onClick={() => run({ op: 'snooze', id: t.id })}
                    >
                      +5 minuti
                    </button>
                  )}
                  <button
                    className={done ? 'primary' : 'icon'}
                    disabled={saving}
                    title={done ? 'Fatto' : 'Annulla avviso'}
                    onClick={() =>
                      done
                        ? run({ op: 'dismiss', id: t.id })
                        : ask(
                            'Eliminare ' + (t.text ? 'il promemoria «' + t.text + '»' : 'il timer') + '?',
                            () => run({ op: 'dismiss', id: t.id })
                          )
                    }
                  >
                    {done ? (
                      <>
                        <Check />
                        Fatto
                      </>
                    ) : (
                      <Trash2 />
                    )}
                  </button>
                </div>
              </div>
            )
          })}
          {!timers.length && (
            <div className="sheet">
              <Empty icon={Timer}>Nessun avviso in programma</Empty>
            </div>
          )}
        </div>
      </div>
    </Page>
  )
}
export function Memory({ facts, reload, ask, toast }) {
  const [fact, set] = useState('')
  const [kind, setKind] = useState('long')
  const [userId, setUserId] = useState('default')
  const [projectId, setProjectId] = useState('')
  const [checkpoint, setCheckpoint] = useState<Record<string,string>>({})

  const [chatId, setChatId] = useState('')
  useEffect(()=>setCheckpoint({}),[userId,projectId,chatId,kind])
  const [users, setUsers] = useState([{id:'default',name:'Utente principale'}])
  useEffect(() => { api('memory-users').then(setUsers).catch(e=>toast(clean(e))) }, [])
  const [query, setQuery] = useState('')
  const [archive, setArchive] = useState(false)
  const [results, setResults] = useState<any[]>([])
  const [editor, edit] = useState<any>()
  useEffect(()=>{
    let stopped=false
    const timer=setTimeout(async()=>{
      const scope={userId,projectId,chatId}
      try {
        const rows=archive ? await api('memory-archive',scope) : query.trim() ? await api('memory-search',query,scope) : []
        if(!stopped)setResults(rows)
      } catch(e){if(!stopped)toast(clean(e))}
    },200)
    return ()=>{stopped=true; clearTimeout(timer)}
  },[userId,projectId,chatId,archive,query,facts])
  const visible=(archive || query.trim())?results:[...facts].reverse()
  const exportMemory = async () => {
    try { const data=await api('memory-export',{userId}); const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'}); const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download='iris-memoria.json'; a.click(); URL.revokeObjectURL(a.href) } catch(e) { toast(clean(e)) }
  }
  const importMemory = async (e) => {
    const file=e.target.files?.[0]; e.target.value=''; if(!file)return
    try { const result=await api('memory-import',JSON.parse(await file.text())); toast(`Importati ${result.imported} ricordi.`); reload() } catch(err) { toast(clean(err)) }
  }
  return (
    <Page
      title="Memoria"
      description="Memoria locale a livelli, separata per utente, progetto e conversazione. I ricordi sensibili vengono rifiutati."
    >
      <Timeline/>
      <div className="sheet row">
        <label>Utente <select value={userId} onChange={e=>setUserId(e.target.value)}>{users.map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
        <button onClick={()=>edit({name:''})}><Plus/>Nuovo utente</button>
        {userId!=='default'&&<><button onClick={()=>edit({id:userId,name:users.find(u=>u.id===userId)?.name||''})}><Save/>Rinomina utente</button><button className="danger" onClick={()=>ask('Eliminare utente e tutti i suoi ricordi?',async()=>{await api('memory-user-delete',userId);setUsers(await api('memory-users'));setUserId('default');reload()})}><Trash2/>Elimina utente</button></>}
        <button onClick={exportMemory}>Esporta memoria</button>
        <label className="button">Importa memoria<input type="file" accept="application/json,.json" hidden onChange={importMemory}/></label>
      </div>
      {editor && <form className="sheet row" onSubmit={async e=>{
        e.preventDefault()
        try {
          if ('fact' in editor) await api('memory-update',editor.id,{fact:editor.fact})
          else { const u=await api('memory-user-save',editor); setUsers(await api('memory-users')); setUserId(u.id) }
          edit(null);reload()
        }catch(error){toast(clean(error))}
      }}>
        <input aria-label={'fact' in editor?'Modifica ricordo':'Nome utente'} required maxLength={'fact' in editor?2000:80} value={editor.fact??editor.name}
          onChange={e=>edit({...editor,['fact' in editor?'fact':'name']:e.target.value})}/>
        <button type="submit">Salva modifica</button><button type="button" onClick={()=>edit(null)}>Annulla</button>
      </form>}
      <form
        className="sheet row add"
        onSubmit={async (e) => {
          e.preventDefault()
          if (!fact.trim()) return
          try {
            if (!(await saveCoreMemory({fact:fact.trim(),kind,userId,projectId:projectId.trim(),chatId,checkpoint:kind==='project' ? checkpoint : undefined}))) throw Error('Salvataggio non riuscito')
            set('')
            setCheckpoint({})
            reload()
          } catch (e) {
            toast(clean(e))
          }
        }}
      >
        <Brain />
        <input
          maxLength={600}
          value={fact}
          placeholder="Ad esempio, preferisco risposte brevi"
          onChange={(e) => set(e.target.value)}
        />
        <select aria-label="Tipo di ricordo" value={kind} onChange={e=>setKind(e.target.value)}><option value="short">Breve termine</option><option value="long">Lungo termine</option><option value="preference">Preferenza</option><option value="project">Progetto</option><option value="activity">Attività</option><option value="semantic">Semantica</option></select>
        <input aria-label="ID progetto" maxLength={100} value={projectId} placeholder="Progetto (facoltativo)" onChange={e=>setProjectId(e.target.value)} />
        {kind === 'project' && projectId.trim() && <details>
          <summary>Stato del progetto · usa il ricordo come obiettivo</summary>
          {Object.entries({state:'Stato attuale',decisions:'Decisioni',files:'File coinvolti',issues:'Problemi aperti',next:'Prossimo passo'}).map(([key,label]) =>
            <label key={key}>{label}<input maxLength={350} value={checkpoint[key] || ''}
              onChange={e=>setCheckpoint({...checkpoint,[key]:e.target.value})}/></label>)}
          {userId==='default' && !chatId && <p className="quiet">In chat locale scrivi «Riprendi progetto {projectId.trim()}».</p>}
        </details>}
        <input aria-label="ID conversazione" maxLength={100} value={chatId} placeholder="Chat (facoltativa)" onChange={e=>setChatId(e.target.value)} />
        <button className="primary" disabled={!fact.trim()}>
          <Plus />
          Ricorda
        </button>
      </form>
      <div className="sheet row">
        <input aria-label="Cerca ricordi" disabled={archive} placeholder="Cerca ricordi per concetto" value={query} onChange={e=>setQuery(e.target.value)}/>
        <button onClick={()=>setArchive(!archive)}>{archive?'Torna ai ricordi attivi':'Mostra ricordi superati'}</button>
      </div>
      <div className="stack">
        {visible.filter(x=>(x.userId||'default')===userId && (!projectId || x.projectId===projectId) && (!chatId || x.chatId===chatId) && !!x.archivedAt===archive).map((x) => (
          <div className="sheet row fact" key={x.id||x.timestamp}>
            <Sparkles />
            <div className="grow">
              <b>{x.fact}</b>
              {x.checkpoint && <p className="quiet">{Object.values(x.checkpoint).join(' · ')}</p>}
              <div className="quiet">{x.kind||'long'} · {new Date(x.updatedAt||x.timestamp).toLocaleString('it-IT')} {x.projectId?`· progetto ${x.projectId}`:''}</div>
            </div>
            {!archive && <button className="icon" title="Modifica" onClick={()=>edit({id:x.id,fact:x.fact})}><Save/></button>}
            <button
              className="icon"
              title="Dimentica"
              onClick={() =>
                ask(
                  'Rimuovere il ricordo? Le conversazioni precedenti resteranno nella cronologia.',
                  async () => {
                    x.id ? await api('memory-delete',x.id) : await api('forget', x.timestamp)
                    reload()
                  }
                )
              }
            >
              <Trash2 />
            </button>
          </div>
        ))}
        {!facts.length && <Empty icon={Brain}>Aggiungi un ricordo oppure di’ «Ricorda che…».</Empty>}
      </div>
    </Page>
  )
}
const choices = [...Object.entries(apps), ['timer', 'Timer · 25 minuti'], ['pause', 'Pausa · 2 secondi']]
const label = (id) => choices.find((x) => x[0] === id)?.[1] || id
export function Routines({ flows, reload, ask, toast, go }) {
  const [name, set] = useState(''),
    [steps, list] = useState<string[]>([]),
    [next, choose] = useState('blocco')
  async function save() {
    const title = name.trim().toLowerCase()
    if (!title || !steps.length || flows.some((x) => x.name.toLowerCase() === title))
      return toast('Scegli un nome univoco e aggiungi almeno un’azione.')
    const nodes = steps.map((id, i) => ({
      id: String(i),
      data: {
        tool: { name: id === 'pause' ? 'WAIT' : id === 'timer' ? 'timer' : 'open_app' },
        inputs: { app_name: id, milliseconds: 2000, seconds: 1500 }
      }
    }))
    const edges = steps.slice(1).map((_, i) => ({ source: String(i), target: String(i + 1) }))
    await api('save-workflows', [...flows, { name: name.trim(), nodes, edges }])
    await reload()
    list([])
    set('')
    toast('Routine creata')
  }
  return (
    <Page
      title="Routine"
      description="Combina le azioni e richiamale con «Avvia routine» seguito dal nome."
    >
      <div className="split">
        <div className="sheet settingsform">
          <h2>
            <Blocks />
            Crea una routine
          </h2>
          <label>
            Nome
            <input
              placeholder="Ad esempio, Studio"
              value={name}
              onChange={(e) => set(e.target.value)}
              maxLength={45}
            />
          </label>
          <label>
            Azione
            <div className="row">
              <select className="grow" value={next} onChange={(e) => choose(e.target.value)}>
                {choices.map(([id, n]) => (
                  <option key={id} value={id}>
                    {n}
                  </option>
                ))}
              </select>
              <button
                title="Aggiungi azione"
                className="secondary"
                disabled={steps.length >= 12}
                onClick={() => list([...steps, next])}
              >
                <Plus />
                Aggiungi
              </button>
            </div>
          </label>
          {steps.map((s, i) => (
            <div key={i} className="row step">
              <small>{i + 1}</small>
              <span className="grow">{label(s)}</span>
              <button
                className="icon"
                title="Rimuovi"
                onClick={() => list(steps.filter((_, k) => i !== k))}
              >
                <X />
              </button>
            </div>
          ))}
          <button
            className="primary"
            disabled={!steps.length || !name.trim()}
            onClick={() => save().catch((e) => toast(clean(e)))}
          >
            <Save />
            Salva routine
          </button>
        </div>
        <div className="stack">
          {flows.map((f, i) => (
            <div className="sheet flow" key={i}>
              <div className="row">
                <h2 className="grow">{f.name}</h2>
                <button
                  className="icon"
                  title="Elimina"
                  onClick={() =>
                    ask('Eliminare questa routine?', async () => {
                      await api(
                        'save-workflows',
                        flows.filter((x) => x.name !== f.name)
                      )
                      await reload()
                    })
                  }
                >
                  <Trash2 />
                </button>
              </div>
              <p>{f.nodes.map((x) => label(x.data.inputs.app_name)).join('  →  ')}</p>
              <button className="secondary" onClick={() => go('Avvia routine ' + f.name)}>
                <Play />
                Avvia
              </button>
            </div>
          ))}
          {!flows.length && <Empty icon={Blocks}>Le routine salvate appariranno qui.</Empty>}
        </div>
      </div>
    </Page>
  )
}
export function Tools({ go, pick, toast }) {
  const [mode, choose] = useState('weather'),
    [value, set] = useState(''),
    [devices, show] = useState<any>(null)
  const modes = [
    ['weather', CloudSun, 'Meteo', 'Meteo a '],
    ['web', Globe2, 'Web', 'Cerca sul web '],
    ['map', MapPinned, 'Mappa', 'Mappa di '],
    ['file', FileSearch, 'File', 'Cerca file ']
  ] as const
  return (
    <Page title="Strumenti" description="Azioni esplicite e collegamenti del tuo assistente.">
      <div className="split">
        <div className="sheet settingsform">
          <h2>
            <Monitor />
            Sul PC
          </h2>
          <div className="appgrid">
            {Object.entries(apps).map(([id, name]) => (
              <button className="secondary" key={id} onClick={() => go('Apri ' + name)}>
                {name}
                <ArrowRight />
              </button>
            ))}
          </div>
          <button className="secondary" onClick={() => go('Stato del PC')}>
            <Activity />
            Prestazioni del computer
          </button>
          <button className="secondary" onClick={() => go('Timer di 5 minuti')}>
            <Timer />
            Timer di 5 minuti
          </button>
        </div>
        <div className="stack">
          <div className="sheet settingsform">
            <h2>
              <Search />
              Ricerca
            </h2>
            <div className="inline">
              {modes.map(([id, Icon, label]) => (
                <button
                  className={id === mode ? 'primary' : 'secondary'}
                  key={id}
                  onClick={() => choose(id)}
                >
                  <Icon />
                  {label}
                </button>
              ))}
            </div>
            <form
              className="row"
              onSubmit={(e) => {
                e.preventDefault()
                if(mode==='weather' && !value.trim()) go('meteo?')
                else if (value.trim()) go(modes.find((x) => x[0] === mode)[3] + value)
              }}
            >
              <input
                placeholder={
                  mode === 'file'
                    ? 'Nome o parte del nome'
                    : mode === 'web'
                      ? 'Termini di ricerca'
                      : mode==='weather' ? 'San Giovanni Rotondo' : 'Città o località'
                }
                value={value}
                onChange={(e) => set(e.target.value)}
              />
              <button className="primary" title="Cerca" disabled={mode!=='weather' && !value.trim()}>
                <ArrowRight />
              </button>
            </form>
            <p className="quiet">
              {mode === 'file'
                ? 'Ricerca automatica per nome su C:\\.'
                : mode==='weather' ? 'Open-Meteo riceve la località. Se lasci il campo vuoto uso San Giovanni Rotondo.' : 'Il servizio esterno riceverà la ricerca solo dopo la tua conferma.'}
            </p>
          </div>
          <div className="sheet settingsform">
            <h2>
              <Camera />
              Visione locale
            </h2>
            <div className="inline">
              <button className="secondary" onClick={() => pick('capture')}>
                <Monitor />
                Schermo
              </button>
              <button className="secondary" onClick={() => pick('camera')}>
                <Camera />
                Fotocamera
              </button>
              <button className="secondary" onClick={() => pick('select-file')}>
                <FolderOpen />
                File
              </button>
            </div>
          </div>
          <div className="sheet settingsform">
            <h2>
              <Smartphone />
              Android
            </h2>
            <p className="quiet">Legge solo lo stato dei dispositivi collegati via ADB.</p>
            <button
              className="secondary"
              onClick={() =>
                api('device')
                  .then(show)
                  .catch((e) => toast(clean(e)))
              }
            >
              Verifica dispositivi
            </button>
            {devices && (
              <p>
                {devices.length
                  ? devices.map((x) => x.model + ' · ' + x.status).join(', ')
                  : 'Nessun dispositivo collegato.'}
              </p>
            )}
          </div>
        </div>
      </div>
    </Page>
  )
}
export function Settings({
  prefs,
  change,
  engine,
  mic,
  testVoice,
  toast,
  audio,
  providers,
  openProviders,
  voiceCfg,
  saveVoice
}) {
  const [draft, set] = useState(prefs)
  const { outputs, speaking, mics, switchMic, probe, testMic, meter, peak, scanMics, mode, locked } = audio
  const unavailable = !!prefs.outputId && !outputs.some((x) => x.id === prefs.outputId)
  const missing = !!prefs.micId && !mics.some((x) => x.id === prefs.micId)
  const active = mics.find((x) => x.id === prefs.micId)
  const feedback = probe
    ? peak > 0.015
      ? 'Segnale rilevato'
      : 'Parla per verificare il livello…'
    : peak > 0.015
      ? 'Prova completata · Segnale rilevato'
      : peak < 0
        ? 'Nessun segnale. Controlla il tasto mute.'
        : 'Prova di 10 s senza trascrizione'
  return (
    <Page title="Impostazioni" description="Profilo personale e controlli locali di IRIS.">
      <div className="split preferences">
        <div className="stack">
          <div className="sheet settingsform">
            <h2>
              <Settings2 />
              Personalizza IRIS
            </h2>
            <label>
              Nome da usare nei saluti
              <input
                value={draft.name}
                maxLength={60}
                placeholder="Il tuo nome"
                onChange={(e) => set({ ...draft, name: e.target.value })}
              />
            </label>
            <label>
              Stile delle risposte
              <textarea
                value={draft.persona}
                maxLength={600}
                placeholder="Ad esempio, rispondi in italiano con esempi pratici."
                onChange={(e) => set({ ...draft, persona: e.target.value })}
              />
            </label>
            <button
              className="primary"
              onClick={async () => {
                await change({ name: draft.name, persona: draft.persona })
                toast('Profilo salvato')
              }}
            >
              <Save />
              Salva profilo
            </button>
            <div className="row option">
              <div className="grow">
                <b>Riduci le animazioni</b>
                <p>Limita il movimento della sfera.</p>
              </div>
              <Toggle
                label="Riduci le animazioni"
                on={prefs.reduce}
                change={(reduce) => change({ reduce })}
              />
            </div>
          </div>
          <div className="sheet settingsform">
            <h2>
              <Orbit />
              Motori e API
            </h2>
            <p>
              {providers.active === 'free'
                ? 'FreeLLMAPI · ' + providers.free.model
                : providers.active === 'club'
                  ? 'Hack Club AI · ' + providers.club.model
                  : engine.ready
                    ? engine.fixedModel ? 'Modello bloccato · ' + engine.model : 'Routing automatico · ' + (engine.models?.length || 0) + ' modelli locali'
                    : engine.reason}
            </p>
            <button type="button" className="secondary" onClick={openProviders}>
              <Globe2 />
              Scegli motore e API
            </button>
            <p className="quiet">
              La voce viene riconosciuta sul PC. Il modello locale usa fino a 12 messaggi, le API solo gli
              ultimi 6 messaggi della sessione online. Gli allegati restano locali.
            </p>
            <p className="quiet">
              IRIS Personale 3.1.1 · Versione indipendente basata su IRIS AI 1.2.3, © 2026 Harsh Pandey,
              licenza MIT.
            </p>
          </div>
          <div className="sheet settingsform">
            <h2>
              <Activity />
              Risorse del PC
            </h2>
            <label>
              Modalità risorse
              <select
                aria-label="Modalità risorse"
                value={prefs.resourceMode || 'auto'}
                onChange={(e) => change({ resourceMode: e.target.value })}
              >
                <option value="auto">Auto · bilanciata (3 agenti, visione ogni 3,5 s)</option>
                <option value="eco">Eco · 1 agente, visione ogni 6 s</option>
                <option value="high">Prestazioni · 4 agenti, visione ogni 2,5 s</option>
              </select>
            </label>
            <p className="quiet">
              Regola il numero di agenti in parallelo e la frequenza dell’osservazione dello schermo. La memoria del modello
              locale e il caricamento su disco non cambiano.
            </p>
          </div>
        </div>
        <div className="stack">
          <div className="sheet settingsform micsettings">
            <div className="row">
              <h2 className="grow">
                <Mic />
                Microfono
              </h2>
              <button className="icon" title="Aggiorna microfoni" onClick={scanMics}>
                <RefreshCw />
              </button>
            </div>
            <select
              aria-label="Microfono di ingresso"
              title={active?.name || prefs.micName}
              value={prefs.micId}
              disabled={locked && !probe}
              onChange={(e) => switchMic(e.target.value).catch((e) => toast(clean(e)))}
            >
              {missing && (
                <option value={prefs.micId} disabled>
                  {prefs.micName} · scollegato
                </option>
              )}
              {mics.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
            <div className="row testinput">
              <button className="secondary" disabled={!probe && (locked || missing)} onClick={testMic}>
                <AudioLines />
                {probe ? 'Termina prova' : 'Prova microfono'}
              </button>
              <div className="grow">
                <div
                  className="inputmeter"
                  role="meter"
                  aria-label="Livello microfono"
                  aria-valuenow={Math.round(meter * 100)}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <i style={{ width: Math.round(meter * 100) + '%' }} />
                </div>
                <p className="quiet">{missing ? 'Seleziona un altro ingresso' : feedback}</p>
              </div>
            </div>
            <label>
              Sensibilità · {prefs.sensitivity ?? 45}%
              <input aria-label="Sensibilità microfono" type="range" min="5" max="95" value={prefs.sensitivity ?? 45}
                onChange={(e) => change({ sensitivity: Number(e.target.value) })} />
            </label>
            <div className="row option">
              <div className="grow"><b>Push-to-talk</b><p>Tieni premuto il microfono per parlare; rilascia per inviare.</p></div>
              <Toggle label="Push-to-talk" on={!!prefs.pushToTalk} change={(pushToTalk) => change({ pushToTalk })} />
            </div>
            <div className="row option">
              <div className="grow">
                <b>Hey IRIS</b>
                <p>
                  {probe
                    ? 'Riconoscimento sospeso durante la prova.'
                    : mode === 'wake'
                      ? 'In ascolto. Attendi «Ti ascolto» prima di parlare.'
                      : 'Attiva l’ascolto locale con l’app aperta.'}
                </p>
              </div>
              <Toggle label="Hey IRIS" on={prefs.wake} change={mic} />
            </div>
          </div>
          <div className="sheet settingsform">
            <h2>
              <Volume2 />
              Voce italiana
            </h2>
            <VoiceProviders voiceCfg={voiceCfg} saveVoice={saveVoice} prefs={prefs} change={change} toast={toast} />
            <label>
              Uscita audio
              <select
                aria-label="Uscita audio"
                disabled={speaking}
                value={prefs.outputId}
                onChange={(e) => {
                  const outputId = e.target.value
                  change({
                    outputId,
                    outputName: outputId ? outputs.find((x) => x.id === outputId)?.name : ''
                  })
                }}
              >
                {unavailable && (
                  <option value={prefs.outputId} disabled>
                    {prefs.outputName} · scollegato
                  </option>
                )}
                {outputs.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="row option">
              <div className="grow">
                <b>Segnale di attivazione</b>
                <p>Un suono breve dopo «Hey IRIS».</p>
              </div>
              <Toggle
                label="Segnale di attivazione"
                on={prefs.chime}
                change={(chime) => change({ chime })}
              />
            </div>
            <div className="row option">
              <div className="grow">
                <b>Leggi le risposte vocali</b>
                <p>I messaggi digitati restano silenziosi.</p>
              </div>
              <Toggle label="Leggi le risposte" on={prefs.voice} change={(voice) => change({ voice })} />
            </div>
            <div className="voicelevels">
              <label>
                Volume · {prefs.volume}%
                <input
                  aria-label="Volume di IRIS"
                  type="range"
                  min="0"
                  max="100"
                  step="1"
                  value={prefs.volume}
                  onChange={(e) => change({ volume: Number(e.target.value) })}
                />
              </label>
              <label>
                Velocità · {draft.rate}
                <input
                  type="range"
                  min="-3"
                  max="4"
                  value={draft.rate}
                  onChange={(e) => {
                    const rate = Number(e.target.value)
                    set({ ...draft, rate })
                    change({ rate })
                  }}
                />
              </label>
            </div>
            <button
              className="secondary"
              disabled={
                probe || mode === 'command' || unavailable || (!speaking && (!prefs.volume || locked))
              }
              onClick={testVoice}
            >
              <Volume2 />
              {speaking ? 'Interrompi voce' : 'Prova la voce'}
            </button>
          </div>
        </div>
      </div>
    </Page>
  )
}
