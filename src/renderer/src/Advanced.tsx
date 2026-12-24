// Advanced panels: multi-provider voice configuration (Settings), plugin + MCP hub ("Estensioni")
// and isolated self-development workflow ("Sviluppo").
// Everything here calls real main-process IPC handlers and never fakes success.
import React, { useEffect, useState } from 'react'
import {
  Activity,
  Blocks,
  Server,
  Plug,
  RefreshCw,
  ShieldCheck,
  Code2,
  FlaskConical,
  RotateCcw,
  Trash2,
  Plus,
  Check,
  X,
  Save,
  KeyRound,
  LoaderCircle,
  FolderOpen,
  AlertTriangle,
  CheckCircle2,
  XCircle
} from 'lucide-react'
import { api, clean } from './services/Iris-voice-ai'
import './advanced.css'

export const VOICE_OPTIONS: Array<[string, string]> = [
  ['paola', 'Piper · voce neurale locale'],
  ['windows', 'Windows · SAPI italiano'],
  ['gateway', 'FreeLLMAPI · voce online'],
  ['openai', 'OpenAI-compatibile / Kokoro locale'],
  ['elevenlabs', 'ElevenLabs'],
  ['azure', 'Azure Speech'],
  ['google', 'Google Cloud TTS']
]
const CLOUD = ['openai', 'elevenlabs', 'azure', 'google']

function Switch({ on, change, label }) {
  return (
    <button
      type="button"
      className={'toggle ' + (on ? 'enabled' : '')}
      role="switch"
      aria-label={label}
      aria-checked={!!on}
      onClick={() => change(!on)}
    >
      <i />
    </button>
  )
}

const RISK_LABEL: Record<string, string> = {
  ordinary: 'Operazione ordinaria',
  confirm: 'Richiede autorizzazione',
  blocked: 'Bloccata'
}

function assessmentText(a: any) {
  if (!a) return ''
  const parts: string[] = []
  if (a.what) parts.push('Cosa: ' + a.what)
  if (a.why) parts.push('Perché: ' + a.why)
  if (Array.isArray(a.reasons) && a.reasons.length && !a.why) parts.push('Motivi: ' + a.reasons.join(' '))
  if (Array.isArray(a.categories) && a.categories.length) parts.push('Categorie: ' + a.categories.join(', '))
  if (a.consequences) parts.push('Conseguenze: ' + a.consequences)
  return parts.join(' · ')
}

// ---------------------------------------------------------------------------
// Voice: provider selector + per-provider configuration; keys go to the main
// process, are encrypted with safeStorage and are never sent back to the UI.
export function VoiceProviders({ voiceCfg, saveVoice, prefs, change, toast }) {
  const [draft, setDraft] = useState<any>(voiceCfg || { provider: 'paola', fallback: true })
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    setDraft(voiceCfg || { provider: 'paola', fallback: true })
  }, [voiceCfg])
  const [piper, setPiper] = useState<any>(null)
  const [verify, setVerify] = useState(true)
  const [sha256, setSha256] = useState('')
  useEffect(() => {
    api('piper-status')
      .then(setPiper)
      .catch((e) => toast(clean(e)))
  }, [])
  async function install(component: string) {
    setBusy(true)
    try {
      setPiper(
        await api('piper-install', {
          component,
          verify,
          sha256: sha256.trim()
        })
      )
      toast('Installazione Piper completata.')
    } catch (e) {
      toast(clean(e))
    } finally {
      setBusy(false)
    }
  }
  const setPiperDraft = (patch: any) => setDraft({ ...draft, piper: { ...draft.piper, ...patch } })
  const provider = draft.provider || 'paola'
  const cloud = CLOUD.includes(provider)
  const box = draft[provider] || {}
  const setBox = (patch: any) => setDraft({ ...draft, [provider]: { ...box, ...patch } })

  async function save(extra: any = {}, message = 'Voce salvata.') {
    setBusy(true)
    try {
      const body: any = { provider, fallback: draft.fallback !== false, piper: draft.piper }
      if (provider === 'gateway') {
        body.provider = 'gateway'
      } else if (cloud) {
        body[provider] = { ...box }
        if (key.trim()) body[provider].key = key.trim()
      }
      await saveVoice(body)
      if (key.trim()) setKey('')
      toast(message)
    } catch (e) {
      toast(clean(e))
    } finally {
      setBusy(false)
    }
  }

  async function forget(id: string) {
    setBusy(true)
    try {
      await saveVoice({ provider, fallback: draft.fallback !== false, [id]: { forget: true } })
      setKey('')
      toast('Chiave vocale rimossa da IRIS.')
    } catch (e) {
      toast(clean(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="voicemulti">
      <label>
        Sintesi vocale
        <select
          aria-label="Sintesi vocale"
          value={provider}
          onChange={(e) => {
            setKey('')
            setDraft({ ...draft, provider: e.target.value })
          }}
        >
          {VOICE_OPTIONS.map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {provider === 'paola' && (
        <fieldset disabled={busy}>
          <legend>Piper locale · gestione voci</legend>
          <label>
            Voce italiana
            <select
              aria-label="Voce Piper"
              value={draft.piper?.voice || 'it_IT-paola-medium'}
              onChange={(e) => setPiperDraft({ voice: e.target.value })}
            >
              {(
                piper?.voices || [
                  { id: 'it_IT-paola-medium', label: 'Paola' },
                  { id: 'it_IT-riccardo-x_low', label: 'Riccardo' }
                ]
              ).map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                  {v.ready ? ' · pronta' : ' · da configurare'}
                </option>
              ))}
            </select>
          </label>
          <label>
            Velocità Piper · {draft.piper?.speed || 1}×
            <input
              aria-label="Velocità Piper"
              type="range"
              min="0.65"
              max="1.5"
              step="0.05"
              value={draft.piper?.speed || 1}
              onChange={(e) => setPiperDraft({ speed: Number(e.target.value) })}
            />
          </label>
          <label>
            Tono Piper · {draft.piper?.pitch || 0} semitoni
            <input
              aria-label="Tono Piper"
              type="range"
              min="-3"
              max="3"
              step="1"
              value={draft.piper?.pitch || 0}
              onChange={(e) => setPiperDraft({ pitch: Number(e.target.value) })}
            />
          </label>
          <p className="quiet">
            Tono ottenuto con elaborazione audio e compensazione della durata; non è un controllo nativo di
            Piper. Salva voce prima della prova.
          </p>
          {piper && (
            <>
              <p className="quiet">Cartella: {piper.root}</p>
              {piper.voices.map((v) => (
                <p key={v.id}>
                  {v.label}: {v.installed ? 'modello presente' : 'modello assente'} · motore {v.runtime}
                  {!v.ready && ' · fallback Windows SAPI'}
                  {v.installed &&
                    !v.nativeCompatible &&
                    ' · per piper.exe scarica la voce compatibile dal gestore'}
                </p>
              ))}
            </>
          )}
          <details>
            <summary>Download guidato dai repository ufficiali</summary>
            <p>
              Scarica solo i componenti scelti. Il runtime Windows proviene dalla release archiviata
              rhasspy/piper 2023.11.14-2 (circa 22 MB); le voci provengono dalla revisione v1.0.0 di
              rhasspy/piper-voices su Hugging Face, compatibile con questo runtime. I file restano sul PC;
              nessun avvio durante il download.
            </p>
            <label>
              <input type="checkbox" checked={verify} onChange={(e) => setVerify(e.target.checked)} />
              Verifica le voci con i checksum pubblicati nel catalogo
            </label>
            <label>
              SHA-256 atteso, facoltativo
              <input
                aria-label="SHA-256 Piper"
                value={sha256}
                onChange={(e) => setSha256(e.target.value)}
                placeholder="64 cifre esadecimali"
              />
            </label>
            <p className="quiet">
              Per il runtime la fonte non pubblica un checksum: senza hash atteso controlliamo dimensione e
              struttura e registriamo l’hash scaricato.
            </p>
            <div className="inline">
              <button type="button" onClick={() => install('runtime')}>
                Scarica piper.exe · 22 MB
              </button>
              <button type="button" onClick={() => install(draft.piper?.voice || 'it_IT-paola-medium')}>
                Scarica la voce scelta · 28–64 MB
              </button>
            </div>
          </details>
        </fieldset>
      )}
      <p className="quiet">
        {provider === 'paola'
          ? 'Voce neurale italiana eseguita sul PC con Piper. Nessun dato lascia il computer.'
          : provider === 'windows'
            ? 'Voce di Windows (SAPI) in italiano, sempre disponibile come ultimo ripiego.'
            : provider === 'gateway'
              ? 'Le risposte lette ad alta voce vengono inviate al servizio audio di FreeLLMAPI, anche per la chat locale. Se la sintesi fallisce subentra Paola.'
              : 'Provider cloud opzionale: il testo delle risposte viene inviato al servizio scelto solo quando parla IRIS. La chiave è cifrata sul PC.'}
      </p>
      {provider === 'gateway' && (
        <>
          <label>
            Modello audio
            <input
              defaultValue={prefs.speechModel || 'auto'}
              onBlur={(e) => change({ speechModel: e.target.value.trim() || 'auto' })}
            />
          </label>
          <label>
            Voce del servizio
            <input
              defaultValue={prefs.speechVoice || 'alloy'}
              onBlur={(e) => change({ speechVoice: e.target.value.trim() || 'alloy' })}
            />
          </label>
        </>
      )}
      {provider === 'openai' && (
        <>
          <label>
            URL API OpenAI-compatibile
            <input
              value={box.baseUrl || ''}
              onChange={(e) => setBox({ baseUrl: e.target.value })}
              placeholder="https://api.openai.com/v1"
            />
          </label>
          <label>
            Modello TTS
            <input value={box.model || ''} onChange={(e) => setBox({ model: e.target.value })} placeholder="gpt-4o-mini-tts" />
          </label>
          <label>
            Voce
            <input value={box.voice || ''} onChange={(e) => setBox({ voice: e.target.value })} placeholder="alloy" />
          </label>
          <KeyField label="Chiave OpenAI" hasKey={box.hasKey} value={key} set={setKey} busy={busy} forget={() => forget('openai')} />
        </>
      )}
      {provider === 'elevenlabs' && (
        <>
          <label>
            ID voce ElevenLabs
            <input value={box.voiceId || ''} onChange={(e) => setBox({ voiceId: e.target.value })} placeholder="es. 21m00Tcm4TlvDq8ikWAM" />
          </label>
          <label>
            Modello
            <input value={box.modelId || ''} onChange={(e) => setBox({ modelId: e.target.value })} />
          </label>
          <KeyField label="Chiave ElevenLabs" hasKey={box.hasKey} value={key} set={setKey} busy={busy} forget={() => forget('elevenlabs')} />
        </>
      )}
      {provider === 'azure' && (
        <>
          <label>
            Area Azure
            <input value={box.region || ''} onChange={(e) => setBox({ region: e.target.value })} placeholder="westeurope" />
          </label>
          <label>
            Voce Azure
            <input value={box.voice || ''} onChange={(e) => setBox({ voice: e.target.value })} placeholder="it-IT-ElsaNeural" />
          </label>
          <KeyField label="Chiave Azure" hasKey={box.hasKey} value={key} set={setKey} busy={busy} forget={() => forget('azure')} />
        </>
      )}
      {provider === 'google' && (
        <>
          <label>
            Voce Google
            <input value={box.voice || ''} onChange={(e) => setBox({ voice: e.target.value })} placeholder="it-IT-Neural2-A" />
          </label>
          <label>
            Lingua
            <input value={box.languageCode || ''} onChange={(e) => setBox({ languageCode: e.target.value })} placeholder="it-IT" />
          </label>
          <KeyField label="Chiave Google" hasKey={box.hasKey} value={key} set={setKey} busy={busy} forget={() => forget('google')} />
        </>
      )}
      {(cloud || provider === 'gateway') && (
        <div className="row option">
          <div className="grow">
            <b>Ripiego locale</b>
            <p>Se il servizio non risponde usa Paola, poi la voce di Windows.</p>
          </div>
          <Switch
            label="Ripiego vocale locale"
            on={draft.fallback !== false}
            change={(fallback) => setDraft({ ...draft, fallback })}
          />
        </div>
      )}
      <div className="inline">
        <button type="button" className="primary" disabled={busy} onClick={() => save({}, 'Voce salvata.')}>
          {busy ? <LoaderCircle className="spin" /> : <Save />}
          Salva voce
        </button>
      </div>
      <p className="quiet">
        I provider cloud non sono verificabili senza una chiave personale: in assenza di risposta subentra la voce locale.
      </p>
    </div>
  )
}

function KeyField({ label, hasKey, value, set, busy, forget }) {
  return (
    <div className="keyfield">
      <label>
        {label}
        <input
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={value}
          onChange={(e) => set(e.target.value)}
          placeholder={hasKey ? 'Chiave salvata e cifrata · inserisci per sostituirla' : 'Inserisci la chiave API'}
        />
      </label>
      <div className="row">
        <span className={'pill ' + (hasKey ? 'ok' : 'quiet')}>
          <KeyRound />
          {hasKey ? 'Chiave presente' : 'Nessuna chiave'}
        </span>
        {hasKey && (
          <button type="button" className="secondary" disabled={busy} onClick={forget}>
            <Trash2 />
            Dimentica chiave
          </button>
        )}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Estensioni: local plugins (isolated processes) and MCP servers (stdio).
const EMPTY_FORM = { id: '', name: '', command: '', args: '[]', env: '' }

export function Extensions({ toast, ask }) {
  const [dir, setDir] = useState('')
  const [plugins, setPlugins] = useState<any[]>([])
  const [mcpConfig, setMcpConfig] = useState<any[]>([])
  const [servers, setServers] = useState<any[]>([])
  const [tools, setTools] = useState<any[]>([])
  const [operations, setOperations] = useState<any[]>([])
  const [busy, setBusy] = useState('')
  const [form, setForm] = useState<any>(EMPTY_FORM)
  const [loaded, setLoaded] = useState(false)

  async function refreshTools() {
    try {
      setTools((await api('tools-list')) || [])
      setOperations((await api('tool-operations')) || [])
    } catch(e) {toast(clean(e))}
  }
  async function load() {
    try {
      const [pl, ms] = await Promise.all([api('plugins-list'), api('mcp-status')])
      setDir(pl.dir || '')
      setPlugins(pl.plugins || [])
      setMcpConfig(ms.config?.servers || [])
      setServers(ms.servers || [])
      await refreshTools()
    } catch (e) {
      toast(clean(e))
    } finally {
      setLoaded(true)
    }
  }
  useEffect(() => {
    load()
    const timer = setInterval(() => api('tool-operations').then((x) => setOperations(x || [])).catch(e=>toast(clean(e))), 2500)
    return () => clearInterval(timer)
  }, [])

  async function togglePlugin(p: any) {
    setBusy('plugin:' + p.id)
    try {
      if (p.enabled) {
        const r = await api('plugins-set', p.id, false)
        setPlugins(r.plugins || [])
        await refreshTools()
        toast('Plugin disattivato: ' + p.name)
        return
      }
      const first = await api('plugins-set', p.id, true)
      if (first.status === 'approval_required') {
        const title =
          'Attivare il plugin «' +
          p.name +
          '» ' +
          p.version +
          '? ' +
          assessmentText(first.assessment) +
          ' Permessi dichiarati: ' +
          (p.permissions?.length ? p.permissions.join(', ') : 'nessuno') +
          '. Il codice del plugin verrà eseguito in un processo separato.'
        ask(
          title,
          async () => {
            const r = await api('plugins-set', p.id, true, first.approvalId)
            setPlugins(r.plugins || [])
            await refreshTools()
            toast('Plugin attivato: ' + p.name)
          },
          () => api('tool-reject', first.approvalId).catch(e=>toast(clean(e))),
          'Attiva plugin'
        )
      } else {
        setPlugins(first.plugins || [])
        await refreshTools()
      }
    } catch (e) {
      toast(clean(e))
    } finally {
      setBusy('')
    }
  }

  async function connectMcp(token?:string) {
    setBusy('mcp')
    try {
      const r = await api('mcp-connect', token)
      if(r.status==='approval_required') {
        ask('Avviare questi processi MCP con i permessi del tuo utente? '+JSON.stringify(r.commands),
          ()=>connectMcp(r.approvalId), ()=>api('tool-reject',r.approvalId),'Avvia server')
        return
      }
      setServers(r.servers || [])
      setTools(r.tools || [])
      const ok = (r.servers || []).filter((s: any) => s.connected).length
      toast('Server MCP connessi: ' + ok + ' su ' + (r.servers || []).length + '.')
      await refreshTools()
    } catch (e) {
      toast(clean(e))
    } finally {
      setBusy('')
    }
  }

  async function saveMcp(next: any[], message: string) {
    setBusy('mcp-save')
    try {
      const saved=await api('mcp-save', next)
      setMcpConfig(saved.servers)
      setServers([])
      toast(message)
      return true
    } catch (e) {
      toast(clean(e))
      return false
    } finally {
      setBusy('')
    }
  }

  async function addServer() {
    const id = String(form.id || '').trim().toLowerCase()
    const command = String(form.command || '').trim()
    if (!/^[a-z0-9][a-z0-9_-]{1,31}$/i.test(id)) return toast('ID server non valido: usa lettere, numeri, - e _ (2-32 caratteri).')
    if (!command) return toast('Indica il comando del server MCP.')
    if (mcpConfig.some((s) => s.id === id)) return toast('Esiste già un server con questo ID.')
    let args: string[] = []
    try {
      const parsed = JSON.parse(form.args || '[]')
      if (!Array.isArray(parsed) || parsed.some((x) => typeof x !== 'string')) throw Error('no')
      args = parsed
    } catch {
      return toast('Argomenti non validi: scrivi un array JSON di stringhe, ad esempio ["-y","server.js"].')
    }
    let env: Record<string, string> = {}
    if (String(form.env || '').trim()) {
      try {
        const parsed = JSON.parse(form.env)
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw Error('no')
        env = Object.fromEntries(Object.entries(parsed).map(([k, v]) => [String(k), String(v)]))
      } catch {
        return toast('Variabili ambiente non valide: usa un oggetto JSON.')
      }
    }
    const next = [...mcpConfig, { id, name: String(form.name || id).trim().slice(0, 60), command, args, env, enabled: false }]
    if (await saveMcp(next, 'Server MCP salvato. Selezionalo e premi «Connetti server MCP».')) setForm(EMPTY_FORM)
  }

  async function removeServer(id: string) {
    const next = mcpConfig.filter((s) => s.id !== id)
    if (await saveMcp(next, 'Server MCP rimosso dalla configurazione.')) {
      setServers((list) => list.filter((s) => s.id !== id))
      await refreshTools()
    }
  }

  const statusOf = (id: string) => servers.find((s) => s.id === id)
  const [previewTool, changeTool] = useState('pc_search')
  const [parameters, changeParameters] = useState('{}')
  const [preview, showPreview] = useState('')
  async function inspectTool() {
    try {
      const out = await api('tool-run',previewTool,JSON.parse(parameters),{dryRun:true})
      showPreview(JSON.stringify(out.error || {effetto:out.preview,permessi:out.assessment},null,2))
      await refreshTools()
    } catch(e){showPreview(clean(e))}
  }
  const extraTools = tools.filter((t) => t.source !== 'builtin')

  return (
    <section className="page">
      <div className="heading">
        <div>
          <h1>Estensioni</h1>
          <p>Plugin locali isolati e server MCP via stdio. Ogni strumento passa dal controllo autorizzazioni di IRIS.</p>
        </div>
        <button className="secondary" onClick={load} disabled={busy !== ''}>
          <RefreshCw />
          Aggiorna
        </button>
      </div>
      <div className="split preferences">
        <div className="stack">
          <div className="sheet settingsform">
            <h2>
              <Blocks />
              Plugin locali
            </h2>
            <p className="quiet">
              Cartella: <code>{dir || '…'}</code>. Ogni plugin è una sottocartella con <code>plugin.json</code> e un
              modulo CommonJS che esporta <code>call(tool, args, ctx)</code>. L’attivazione richiede la tua conferma e il
              codice gira in un processo separato con tempo massimo.
            </p>
            {!plugins.length && loaded && (
              <p className="quiet">Nessun plugin trovato. Crea una cartella nella directory indicata con manifest e codice.</p>
            )}
            {plugins.map((p) => (
              <div key={p.id} className="work cardrow">
                <div className="row">
                  <div className="grow">
                    <b>{p.name || p.id}</b>{' '}
                    {p.valid ? <span className="pill quiet">{p.version}</span> : <span className="pill bad">Manifest non valido</span>}
                    {p.enabled && <span className="pill ok">Attivo</span>}
                  </div>
                  {p.valid && (
                    <button
                      className={p.enabled ? 'secondary' : 'primary'}
                      disabled={busy !== ''}
                      onClick={() => togglePlugin(p)}
                    >
                      {busy === 'plugin:' + p.id ? <LoaderCircle className="spin" /> : p.enabled ? <X /> : <Check />}
                      {p.enabled ? 'Disattiva' : 'Attiva'}
                    </button>
                  )}
                </div>
                {p.valid ? (
                  <>
                    <p className="quiet">{p.description || 'Senza descrizione.'}</p>
                    <p className="quiet">
                      Permessi: {p.permissions?.length ? p.permissions.join(', ') : 'nessuno'} · Strumenti:{' '}
                      {p.tools?.map((t: any) => t.name).join(', ')}
                    </p>
                  </>
                ) : (
                  <p className="quiet">Errore: {p.error}</p>
                )}
              </div>
            ))}
          </div>
          <div className="sheet settingsform">
            <h2>
              <ShieldCheck />
              Strumenti registrati
            </h2>
            <p className="quiet">
              {extraTools.length
                ? 'Strumenti forniti da plugin e server MCP:'
                : 'Nessuno strumento di plugin o MCP è registrato in questo momento.'}
            </p>
            {extraTools.map((t) => (
              <div key={t.name} className="work cardrow">
                <div className="row">
                  <b className="grow">{t.name}</b>
                  <span className={'pill ' + (t.source === 'mcp' ? 'ok' : 'quiet')}>{t.source}</span>
                </div>
                <p className="quiet">{t.description}</p>
              </div>
            ))}
            <p className="quiet">
              Gli strumenti interni del PC (file, PowerShell, OCR, finestra, ecc.) sono {tools.filter((t) => t.source === 'builtin').length}.
              Le operazioni rischiose richiedono sempre la tua conferma con dettagli e conseguenze.
            </p>
          </div>
          <div className="sheet settingsform">
            <h2>Anteprima strumento</h2>
            <select aria-label="Strumento da verificare" value={previewTool} onChange={e=>{changeTool(e.target.value);showPreview('')}}>
              {tools.map(t=><option key={t.name} value={t.name}>{t.name}</option>)}
            </select>
            <p className="quiet">{tools.find(t=>t.name===previewTool)?.description}</p>
            <textarea aria-label="Parametri JSON" value={parameters} onChange={e=>changeParameters(e.target.value)} />
            <button type="button" className="secondary" onClick={inspectTool}>Verifica senza eseguire</button>
            {preview && <pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{preview}</pre>}
            <h2><Activity /> Cronologia operazioni</h2>
            <p className="quiet">Ultimi 500 esiti locali. Il registro conserva solo metadati.</p>
            {!operations.length ? <p className="quiet">Nessuna operazione registrata in questa sessione.</p> : operations.slice(-30).reverse().map((op) => (
              <div className="work cardrow" key={op.id}>
                <div className="row"><b className="grow">{op.tool}</b><span className={'pill ' + (op.status === 'ok' ? 'ok' : op.status === 'error' || op.status === 'blocked' ? 'bad' : 'quiet')}>{op.status}</span></div>
                <p className="quiet">{new Date(op.startedAt).toLocaleTimeString('it-IT')} · {op.durationMs} ms · {op.risk || 'lettura'}{op.error ? ' · ' + op.error : ''}</p>
              </div>
            ))}
          </div>
        </div>
        <div className="stack">
          <div className="sheet settingsform">
            <h2>
              <Server />
              Server MCP
            </h2>
            <p className="quiet">
              Un server MCP viene avviato come processo locale e contattato via stdio (JSON-RPC 2.0). I suoi strumenti
              diventano disponibili come <code>mcp.&lt;server&gt;.&lt;strumento&gt;</code> e ogni chiamata richiede
              autorizzazione.
            </p>
            <div className="inline">
              <button className="primary" disabled={busy !== '' || !mcpConfig.length} onClick={()=>connectMcp()}>
                {busy === 'mcp' ? <LoaderCircle className="spin" /> : <Plug />}
                Connetti server MCP
              </button>
            </div>
            {servers.map((s) => (
              <div key={s.id} className="work cardrow">
                <div className="row">
                  <b className="grow">{s.name}</b>
                  <span className={'pill ' + (s.connected ? 'ok' : 'bad')}>{s.connected ? 'Connesso' : 'Non connesso'}</span>
                </div>
                {s.error ? <p className="quiet">Errore: {s.error}</p> : <p className="quiet">Strumenti: {s.tools?.join(', ') || 'nessuno'}</p>}
              </div>
            ))}
            {mcpConfig.map((s) => {
              const st = statusOf(s.id)
              return (
                <div key={s.id} className="work cardrow">
                  <div className="row">
                    <b className="grow">{s.name || s.id}</b>
                    <label><input type="checkbox" checked={!!s.enabled} disabled={!!busy}
                      onChange={()=>saveMcp(mcpConfig.map(x=>x.id===s.id?{...x,enabled:!x.enabled}:x),'Selezione aggiornata.')}/>Selezionato</label>
                    <span className="pill quiet">{s.id}</span>
                    <button
                      className="secondary"
                      title="Rimuovi server"
                      disabled={busy !== ''}
                      onClick={() => removeServer(s.id)}
                    >
                      <Trash2 />
                      Rimuovi
                    </button>
                  </div>
                  <p className="quiet">
                    <code>
                      {s.command} {(s.args || []).join(' ')}
                    </code>
                  </p>
                  {st && (
                    <p className="quiet">
                      {st.connected
                        ? 'Connesso · strumenti: ' + (st.tools?.join(', ') || 'nessuno')
                        : 'Non connesso' + (st.error ? ' · ' + st.error : '')}
                    </p>
                  )}
                </div>
              )
            })}
            {!mcpConfig.length && <p className="quiet">Nessun server MCP configurato.</p>}
          </div>
          <div className="sheet settingsform">
            <h2>
              <Plus />
              Aggiungi server MCP
            </h2>
            <label>
              ID
              <input value={form.id} maxLength={32} placeholder="es. filesystem" onChange={(e) => setForm({ ...form, id: e.target.value })} />
            </label>
            <label>
              Nome visualizzato
              <input value={form.name} maxLength={60} placeholder="es. File locali" onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </label>
            <label>
              Comando
              <input value={form.command} maxLength={300} placeholder="es. npx oppure C:\percorso\server.exe" onChange={(e) => setForm({ ...form, command: e.target.value })} />
            </label>
            <label>
              Argomenti (array JSON)
              <input value={form.args} maxLength={1200} placeholder={'["-y","@modelcontextprotocol/server-filesystem","C:\\\\IRIS"]'} onChange={(e) => setForm({ ...form, args: e.target.value })} />
            </label>
            <label>
              Variabili ambiente (oggetto JSON, opzionale)
              <input value={form.env} maxLength={1200} placeholder='{"TOKEN":"..."}' onChange={(e) => setForm({ ...form, env: e.target.value })} />
            </label>
            <button className="secondary" disabled={busy !== ''} onClick={addServer}>
              <Save />
              Salva server MCP
            </button>
            <p className="quiet">IRIS non scarica server: usa solo comandi già presenti sul PC.</p>
          </div>
        </div>
      </div>
    </section>
  )
}

// ---------------------------------------------------------------------------
// Sviluppo: self-development in isolated copies with security scan, build,
// tests, explicit authorization, verification and rollback.
export function Development({ toast, ask }) {
  const [enabled, setEnabled] = useState<boolean | null>(null)
  const [proposals, setProposals] = useState<any[]>([])
  const [analysis, setAnalysis] = useState<any>(null)
  const [problem, setProblem] = useState('')
  const [edits, setEdits] = useState<any[]>([{ path: '', content: '' }])
  const [busy, setBusy] = useState('')
  const [outcome, setOutcome] = useState<any>(null)
  const [showEdits, setShowEdits] = useState('')

  async function load() {
    try {
      const r = await api('selfdev-list')
      setEnabled(r.enabled !== false)
      setProposals(r.proposals || [])
    } catch (e) {
      toast(clean(e))
    }
  }
  useEffect(() => {
    load()
  }, [])

  async function analyze() {
    setBusy('analyze')
    try {
      const r = await api('selfdev-analyze')
      setAnalysis(r)
      toast('Analisi completata: ' + r.findings.length + ' segnalazioni in ' + r.files + ' file.')
    } catch (e) {
      toast(clean(e))
    } finally {
      setBusy('')
    }
  }

  async function propose() {
    const cleanEdits = edits.filter((e) => String(e.path || '').trim())
    if (!problem.trim()) return toast('Descrivi il problema o la funzionalità.')
    if (!cleanEdits.length) return toast('Aggiungi almeno un file da modificare.')
    setBusy('propose')
    try {
      const r = await api('selfdev-propose', { problem: problem.trim(), edits: cleanEdits })
      toast(
        r.status === 'ready'
          ? 'Proposta pronta: sicurezza, build e test superati nella copia isolata.'
          : 'Proposta non superata: controlla sicurezza, build e test.'
      )
      setOutcome(null)
      await load()
    } catch (e) {
      toast(clean(e))
    } finally {
      setBusy('')
    }
  }

  function requestApply(p: any) {
    setBusy('apply:' + p.id)
    api('selfdev-request-apply', p.id)
      .then((r: any) => {
        ask(
          'Installare nel progetto reale la modifica «' +
            p.problem.slice(0, 140) +
            '»? ' +
            assessmentText(r.assessment) +
            ' File coinvolti: ' +
            p.changedFiles.join(', ') +
            '. Prima dell’installazione viene creato un backup; dopo l’installazione IRIS ricompila e riesegue i test, e ripristina tutto se la verifica fallisce. La modifica sarà attiva dopo il riavvio.',
          async () => {
            const res = await api('selfdev-apply', p.id, r.approvalId)
            setOutcome({ id: p.id, ...res })
            toast(
              res.rolledBack
                ? 'Verifica fallita: modifica ripristinata automaticamente.'
                : res.verified
                  ? 'Modifica installata e verificata. Riavvia IRIS per usarla.'
                  : 'Installazione eseguita ma verifica non completata.'
            )
            await load()
          },
          () => api('tool-reject', r.approvalId).catch(e=>toast(clean(e))),
          'Installa e verifica'
        )
      })
      .catch((e) => toast(clean(e)))
      .finally(() => setBusy(''))
  }

  async function rollback(p: any) {
    setBusy('rollback:' + p.id)
    try {
      const r = await api('selfdev-rollback', p.id)
      toast('Ripristinati ' + r.restored.length + ' file, rimossi ' + r.removed.length + '.')
      await load()
    } catch (e) {
      toast(clean(e))
    } finally {
      setBusy('')
    }
  }

  return (
    <section className="page">
      <div className="heading">
        <div>
          <h1>Sviluppo</h1>
          <p>Auto-modifica in più fasi: analisi, copia isolata, controllo sicurezza, build, test, autorizzazione, verifica e rollback.</p>
        </div>
        <button className="secondary" onClick={load} disabled={busy !== ''}>
          <RefreshCw />
          Aggiorna
        </button>
      </div>
      {enabled === false && (
        <div className="sheet settingsform noticebox">
          <p>
            <AlertTriangle />
            Sviluppo del codice non disponibile in questa modalità (pacchetto installato o sorgenti mancanti). Avvia IRIS
            dalla cartella sorgenti per proporre e installare modifiche sperimentali.
          </p>
        </div>
      )}
      <div className="split preferences">
        <div className="stack">
          <div className="sheet settingsform">
            <h2>
              <FlaskConical />
              1 · Diagnosi
            </h2>
            <p className="quiet">Cerca nel codice e negli script segnalazioni TODO/FIXME, console.log residui e possibili problemi di sicurezza.</p>
            <button className="secondary" disabled={busy !== '' || enabled === false} onClick={analyze}>
              {busy === 'analyze' ? <LoaderCircle className="spin" /> : <FlaskConical />}
              Analizza codice
            </button>
            {analysis && (
              <div className="work cardrow">
                <b>
                  {analysis.files} file esaminati · {analysis.findings.length} segnalazioni
                </b>
                {analysis.findings.slice(0, 40).map((f: any, i: number) => (
                  <p key={i} className="quiet">
                    <span className={'pill ' + (f.kind === 'security' ? 'bad' : 'quiet')}>{f.kind}</span> {f.path}
                    {f.line ? ':' + f.line : ''} · {f.message}
                  </p>
                ))}
                {analysis.findings.length > 40 && <p className="quiet">… altre {analysis.findings.length - 40} segnalazioni non mostrate.</p>}
              </div>
            )}
          </div>
          <div className="sheet settingsform">
            <h2>
              <Code2 />
              2 · Proposta di modifica
            </h2>
            <p className="quiet">
              La modifica viene applicata e verificata solo in una copia isolata. Il progetto reale non viene toccato finché
              non autorizzi l’installazione. File ammessi: <code>src/</code>, <code>scripts/</code>, <code>test/</code> e la
              documentazione.
            </p>
            <label>
              Problema o funzionalità
              <textarea value={problem} maxLength={1000} placeholder="Descrivi cosa deve cambiare e perché" onChange={(e) => setProblem(e.target.value)} />
            </label>
            {edits.map((e, i) => (
              <div key={i} className="editrow">
                <div className="row">
                  <input
                    className="grow"
                    aria-label={'Percorso file ' + (i + 1)}
                    value={e.path}
                    placeholder="es. src/main/esempio.ts"
                    onChange={(ev) => setEdits(edits.map((x, j) => (j === i ? { ...x, path: ev.target.value } : x)))}
                  />
                  <button
                    className="secondary"
                    title="Rimuovi file"
                    disabled={edits.length === 1}
                    onClick={() => setEdits(edits.filter((_, j) => j !== i))}
                  >
                    <Trash2 />
                  </button>
                </div>
                <button className="secondary" disabled={!enabled||!!busy||!problem.trim()||!e.path.trim()||!!e.content}
                  onClick={async()=>{
                    setBusy('draft')
                    try {
                      const suggestion=await api('selfdev-draft',e.path,problem)
                      setEdits(current=>current.map((x,j)=>j===i && x.path===e.path && !x.content?suggestion:x))
                      toast('Bozza generata in locale. Rivedi il contenuto prima della verifica.')
                    }catch(error){toast(clean(error))}finally{setBusy('')}
                  }}>Proponi modifica in locale</button>
                <textarea
                  aria-label={'Nuovo contenuto ' + (i + 1)}
                  value={e.content}
                  maxLength={250000}
                  placeholder="Contenuto completo del file dopo la modifica"
                  onChange={(ev) => setEdits(edits.map((x, j) => (j === i ? { ...x, content: ev.target.value } : x)))}
                />
              </div>
            ))}
            <div className="inline">
              <button className="secondary" disabled={edits.length >= 20} onClick={() => setEdits([...edits, { path: '', content: '' }])}>
                <Plus />
                Aggiungi file
              </button>
              <button className="primary" disabled={busy !== '' || enabled === false} onClick={propose}>
                {busy === 'propose' ? <LoaderCircle className="spin" /> : <FlaskConical />}
                Proponi in copia isolata
              </button>
            </div>
          </div>
        </div>
        <div className="stack">
          <div className="sheet settingsform">
            <h2>
              <ShieldCheck />
              3 · Proposte e installazione
            </h2>
            {!proposals.length && <p className="quiet">Nessuna proposta. Le proposte riuscite restano qui fino al riavvio.</p>}
            {proposals.map((p) => (
              <div key={p.id} className="work cardrow">
                <div className="row">
                  <b className="grow">{p.problem.slice(0, 140)}</b>
                  <span className={'pill ' + (p.status === 'ready' ? 'ok' : 'bad')}>{p.status === 'ready' ? 'Pronta' : 'Non superata'}</span>
                  {p.installedAt && <span className="pill ok">Installata</span>}
                </div>
                <p className="quiet">File: {p.changedFiles.join(', ')}</p>
                <p className="quiet">
                  Sicurezza {p.security.ok ? 'ok' : 'NON superata'} · Build {p.build.ok ? 'ok' : 'fallita'} · Test {p.tests.ok ? 'ok' : 'falliti'}
                  {p.security.findings?.length ? ' · ' + p.security.findings.map((f: any) => f.message).join('; ') : ''}
                </p>
                <div className="inline">
                  <button className="secondary" onClick={() => setShowEdits(showEdits === p.id ? '' : p.id)}>
                    {showEdits === p.id ? 'Nascondi diff e output' : 'Revisiona diff e output'}
                  </button>
                  {p.status === 'ready' && (
                    <button className="primary" disabled={busy !== ''} onClick={() => requestApply(p)}>
                      {busy === 'apply:' + p.id ? <LoaderCircle className="spin" /> : <CheckCircle2 />}
                      Installa con verifica
                    </button>
                  )}
                  {p.installedAt && (
                    <button className="secondary" disabled={busy !== ''} onClick={() => rollback(p)}>
                      {busy === 'rollback:' + p.id ? <LoaderCircle className="spin" /> : <RotateCcw />}
                      Ripristina backup
                    </button>
                  )}
                </div>
                {showEdits === p.id && (
                  <>
                    {p.security.findings?.map((f: any, i: number) => (
                      <p key={i} className="quiet">
                        <XCircle /> {f.path}: {f.message}
                      </p>
                    ))}
                    <h3>Diff proposto</h3>
                    <pre className="patch">{p.diff ? p.diff.split('\n').map((line,i)=><span key={i} className={line.startsWith('+')?'plus':line.startsWith('-')?'minus':line.startsWith('@@')?'chunk':''}>{line||' '}</span>):'Diff non disponibile: crea una nuova proposta.'}</pre>
                    <pre>{'BUILD\n' + (p.build.output || '(nessun output)') + '\n\nTEST\n' + (p.tests.output || '(nessun output)')}</pre>
                  </>
                )}
              </div>
            ))}
          </div>
          {outcome && (
            <div className="sheet settingsform">
              <h2>
                {outcome.rolledBack ? <RotateCcw /> : outcome.verified ? <CheckCircle2 /> : <AlertTriangle />}
                Esito verifica
              </h2>
              <p>
                {outcome.rolledBack
                  ? 'La verifica sul progetto reale non è riuscita: IRIS ha ripristinato automaticamente il backup.'
                  : outcome.verified
                    ? 'Modifica installata, ricompilata e verificata con i test. Riavvia IRIS per caricarla.'
                    : 'Installazione eseguita ma verifica non completata.'}
              </p>
              <pre>{'BUILD\n' + (outcome.build?.output || '') + '\n\nTEST\n' + (outcome.tests?.output || '')}</pre>
            </div>
          )}
          <div className="sheet settingsform">
            <h2>
              <FolderOpen />
              Come funziona
            </h2>
            <p className="quiet">
              Le copie di lavoro sono in <code>{'C:\\IRIS\\Sviluppo'}</code> (o nella cartella del profilo di prova). Le modifiche
              che disattivano isolamento, sandbox o sicurezza di Electron vengono sempre rifiutate. Il controllo euristico
              non sostituisce una revisione umana: leggi sempre il diff e l’output di build e test.
            </p>
          </div>
        </div>
      </div>
    </section>
  )
}
