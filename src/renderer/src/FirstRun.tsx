import React, { useEffect, useState } from 'react'
import {
  Check,
  Cpu,
  Download,
  ExternalLink,
  HardDrive,
  Languages,
  LoaderCircle,
  MemoryStick,
  Mic,
  Sparkles,
  Volume2,
  X
} from 'lucide-react'
import { api, clean } from './services/Iris-voice-ai'
import './firstrun.css'

const copy = {
  it: {
    title: 'Benvenuto in IRIS',
    subtitle: 'Prepariamo il tuo assistente personale. Puoi completare ora o configurare tutto più tardi.',
    language: 'Lingua della guida',
    hardware: 'Questo computer',
    cores: 'core',
    gpu: 'Scheda grafica',
    noGpu: 'Non rilevata (possibile uso su CPU o servizi cloud)',
    ram: 'Memoria RAM',
    adviceTitle: 'Consiglio per il modello locale',
    adviceLow: 'Con questa configurazione conviene iniziare con il modello leggero Qwen 2.5 1.5B oppure usare un servizio cloud gratuito configurato in seguito.',
    adviceMid: 'Qwen 2.5 3B è un buon compromesso per questa configurazione.',
    adviceHigh: 'Questa configurazione può gestire Qwen 2.5 7B con buona qualità.',
    voiceTitle: 'Voce e riconoscimento vocale',
    voiceText: 'I modelli vocali Vosk sono gratuiti (licenza Apache 2.0) e vengono scaricati solo su richiesta. Sono necessari per il riconoscimento vocale; la chat funziona anche senza.',
    voiceIt: 'Italiano · 47 MB',
    voiceEn: 'Inglese · 39 MB',
    voiceInstalled: 'Installato',
    voiceMissing: 'Da scaricare',
    voiceInstall: 'Scarica',
    voiceDownloading: 'Download in corso…',
    piperTitle: 'Voce sintetica naturale',
    piperText: 'La voce Piper Paola (italiano) permette a IRIS di parlare in modo naturale. È un download separato da circa 61 MB.',
    piperInstalled: 'Voce Paola installata',
    piperInstall: 'Installa voce Paola',
    piperDownloading: 'Download voce in corso…',
    aiTitle: 'Modello AI locale (opzionale)',
    aiText: 'IRIS può usare un modello locale gratuito tramite Ollama. Ollama non è incluso nel programma: se non lo hai, scaricalo dal sito ufficiale. In alternativa potrai configurare un servizio cloud nelle impostazioni.',
    ollamaFound: 'Ollama rilevato su questo PC',
    ollamaMissing: 'Ollama non risulta installato',
    ollamaOpen: 'Scarica Ollama',
    modelSelect: 'Modello da scaricare',
    pull: 'Scarica modello',
    pullProgress: 'Download modello',
    pulling: 'Scaricamento in corso…',
    pulled: 'Modello pronto',
    m15: 'Qwen 2.5 1.5B · leggero (~1 GB)',
    m3: 'Qwen 2.5 3B · equilibrato (~1.9 GB)',
    m7: 'Qwen 2.5 7B · qualità maggiore (~4.7 GB)',
    privacy: 'I tuoi dati e le tue conversazioni restano in questo profilo e non vengono cancellati durante aggiornamenti o disinstallazione.',
    skip: 'Configura più tardi',
    finish: 'Inizia a usare IRIS',
    loading: 'Verifica della configurazione…',
    refresh: 'Aggiorna stato',
    error: 'Qualcosa non ha funzionato',
    skipNote: 'Puoi ripetere questa guida in seguito dal pannello Motori e API o reinstallando senza perdere i dati.'
  },
  en: {
    title: 'Welcome to IRIS',
    subtitle: 'Let’s prepare your personal assistant. You can finish now or configure everything later.',
    language: 'Guide language',
    hardware: 'This computer',
    cores: 'cores',
    gpu: 'Graphics card',
    noGpu: 'Not detected (CPU or cloud services may be used)',
    ram: 'RAM',
    adviceTitle: 'Local model recommendation',
    adviceLow: 'With this setup, start with the lightweight Qwen 2.5 1.5B model or configure a free cloud service later.',
    adviceMid: 'Qwen 2.5 3B is a good balance for this setup.',
    adviceHigh: 'This setup can run Qwen 2.5 7B with good quality.',
    voiceTitle: 'Speech and voice recognition',
    voiceText: 'Vosk speech models are free (Apache 2.0) and downloaded only on request. They are needed for voice recognition; chat works without them.',
    voiceIt: 'Italian · 47 MB',
    voiceEn: 'English · 39 MB',
    voiceInstalled: 'Installed',
    voiceMissing: 'Not installed',
    voiceInstall: 'Download',
    voiceDownloading: 'Downloading…',
    piperTitle: 'Natural synthetic voice',
    piperText: 'The Piper Paola voice (Italian) lets IRIS speak naturally. It is a separate download of about 61 MB.',
    piperInstalled: 'Paola voice installed',
    piperInstall: 'Install Paola voice',
    piperDownloading: 'Voice download in progress…',
    aiTitle: 'Local AI model (optional)',
    aiText: 'IRIS can use a free local model through Ollama. Ollama is not bundled: if you do not have it, download it from the official website. Alternatively, configure a cloud service in settings.',
    ollamaFound: 'Ollama detected on this PC',
    ollamaMissing: 'Ollama is not installed',
    ollamaOpen: 'Download Ollama',
    modelSelect: 'Model to download',
    pull: 'Download model',
    pullProgress: 'Model download',
    pulling: 'Downloading…',
    pulled: 'Model ready',
    m15: 'Qwen 2.5 1.5B · lightweight (~1 GB)',
    m3: 'Qwen 2.5 3B · balanced (~1.9 GB)',
    m7: 'Qwen 2.5 7B · higher quality (~4.7 GB)',
    privacy: 'Your data and conversations stay in this profile and are not deleted by updates or uninstallation.',
    skip: 'Configure later',
    finish: 'Start using IRIS',
    loading: 'Checking configuration…',
    refresh: 'Refresh status',
    error: 'Something went wrong',
    skipNote: 'You can revisit this guide later from Motori e API or by reinstalling without losing your data.'
  }
} as const

export function FirstRun() {
  const [state, setState] = useState<any>(null)
  const [lang, setLang] = useState<'it' | 'en'>('it')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [progress, setProgress] = useState<any>({})
  const [model, setModel] = useState('qwen2.5:3b')
  const [pulled, setPulled] = useState('')
  const t = copy[lang]

  function refresh() {
    return api('firstrun-get')
      .then((d) => {
        setState(d)
        return d
      })
      .catch((e) => setError(clean(e)))
  }

  useEffect(() => {
    refresh()
    if (!window.iris?.subscribe) return
    return window.iris.subscribe((m: any) => {
      if (m.type === 'firstrun-voice') setProgress((p: any) => ({ ...p, ['voice-' + m.lang]: m.message }))
      else if (m.type === 'firstrun-pull') setProgress((p: any) => ({ ...p, pull: m }))
      else if (m.type === 'notice' && busy === 'piper') setProgress((p: any) => ({ ...p, piper: m.message }))
    })
  }, [])

  if (!state || !state.needed || state.completed) return null

  const hw = state.hardware || {}
  const ram = Number(hw.ramGB) || 0
  const advice = ram >= 16 ? t.adviceHigh : ram >= 8 ? t.adviceMid : t.adviceLow
  const voices = state.voice?.languages || []
  const piperVoice = state.piper?.voices?.[0]

  async function installVoice(langCode: string) {
    setBusy('voice-' + langCode)
    setError('')
    setProgress((p: any) => ({ ...p, ['voice-' + langCode]: '…' }))
    try {
      const next = await api('voice-model-install', langCode)
      setState((s: any) => ({ ...s, voice: next }))
    } catch (e) {
      setError(clean(e))
    } finally {
      setBusy('')
    }
  }

  async function installPiper() {
    setBusy('piper')
    setError('')
    setProgress((p: any) => ({ ...p, piper: '…' }))
    try {
      const next = await api('piper-install', { component: piperVoice.id })
      setState((s: any) => ({ ...s, piper: next }))
    } catch (e) {
      setError(clean(e))
    } finally {
      setBusy('')
    }
  }

  async function pullModel() {
    setBusy('pull')
    setError('')
    setPulled('')
    setProgress((p: any) => ({ ...p, pull: null }))
    try {
      await api('firstrun-pull-model', model)
      setPulled(model)
      await refresh()
    } catch (e) {
      setError(clean(e))
    } finally {
      setBusy('')
    }
  }

  async function complete(skipped: boolean) {
    setBusy('done')
    setError('')
    try {
      await api('firstrun-complete', { language: lang, skipped })
      setState((s: any) => ({ ...s, completed: true, needed: false }))
    } catch (e) {
      setError(clean(e))
      setBusy('')
    }
  }

  const pull = progress.pull
  const pullPercent = pull?.total ? Math.min(100, Math.round((pull.completed / pull.total) * 100)) : 0

  return (
    <div className="firstrun-backdrop" data-testid="firstrun">
      <div className="firstrun-card" role="dialog" aria-modal="true" aria-label={t.title}>
        <header className="firstrun-head">
          <div className="firstrun-brand">
            <span className="firstrun-spark"><Sparkles /></span>
            <div>
              <h1>{t.title}</h1>
              <p>{t.subtitle}</p>
            </div>
          </div>
          <div className="firstrun-lang" aria-label={t.language}>
            <Languages />
            <button className={lang === 'it' ? 'active' : ''} onClick={() => setLang('it')}>Italiano</button>
            <button className={lang === 'en' ? 'active' : ''} onClick={() => setLang('en')}>English</button>
          </div>
        </header>

        <div className="firstrun-body">
          <section className="firstrun-section">
            <h2><Cpu /> {t.hardware}</h2>
            <div className="firstrun-hw">
              <div><span>CPU</span><strong>{hw.cpu || 'CPU'}</strong><small>{hw.cores || 0} {t.cores}</small></div>
              <div><span><MemoryStick /> {t.ram}</span><strong>{ram ? ram + ' GB' : '—'}</strong></div>
              <div><span><HardDrive /> {t.gpu}</span><strong>{hw.gpuName || t.noGpu}</strong>{hw.gpuName && hw.vramGB ? <small>{hw.vramGB} GB VRAM</small> : null}</div>
            </div>
            <div className="firstrun-advice"><Sparkles /> <span><strong>{t.adviceTitle}:</strong> {advice}</span></div>
          </section>

          <section className="firstrun-section">
            <h2><Mic /> {t.voiceTitle}</h2>
            <p>{t.voiceText}</p>
            <div className="firstrun-options">
              {voices.map((v: any) => (
                <div className="firstrun-option" key={v.lang}>
                  <div>
                    <strong>{v.lang === 'it' ? t.voiceIt : t.voiceEn}</strong>
                    <small>{v.label}</small>
                    {busy === 'voice-' + v.lang && <small className="firstrun-progress">{progress['voice-' + v.lang] || t.voiceDownloading}</small>}
                  </div>
                  {v.installed ? (
                    <span className="firstrun-done"><Check /> {t.voiceInstalled}</span>
                  ) : (
                    <button className="firstrun-button" disabled={!!busy} onClick={() => installVoice(v.lang)}>
                      {busy === 'voice-' + v.lang ? <LoaderCircle className="spin" /> : <Download />}
                      {busy === 'voice-' + v.lang ? t.voiceDownloading : t.voiceInstall}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>

          {piperVoice && (
            <section className="firstrun-section">
              <h2><Volume2 /> {t.piperTitle}</h2>
              <p>{t.piperText}</p>
              <div className="firstrun-option">
                <div>
                  <strong>{piperVoice.label}</strong>
                  {busy === 'piper' && <small className="firstrun-progress">{progress.piper === '…' ? t.piperDownloading : progress.piper || t.piperDownloading}</small>}
                </div>
                {piperVoice.installed ? (
                  <span className="firstrun-done"><Check /> {t.piperInstalled}</span>
                ) : (
                  <button className="firstrun-button" disabled={!!busy} onClick={installPiper}>
                    {busy === 'piper' ? <LoaderCircle className="spin" /> : <Download />}
                    {busy === 'piper' ? t.piperDownloading : t.piperInstall}
                  </button>
                )}
              </div>
            </section>
          )}

          <section className="firstrun-section">
            <h2><Sparkles /> {t.aiTitle}</h2>
            <p>{t.aiText}</p>
            <div className="firstrun-ai">
              <div className="firstrun-ollama">
                <span className={state.ollamaInstalled ? 'firstrun-done' : 'firstrun-missing'}>
                  {state.ollamaInstalled ? <><Check /> {t.ollamaFound}</> : <><X /> {t.ollamaMissing}</>}
                </span>
                {!state.ollamaInstalled && (
                  <button className="firstrun-button secondary" onClick={() => api('firstrun-open-ollama')}>
                    <ExternalLink /> {t.ollamaOpen}
                  </button>
                )}
              </div>
              <label className="firstrun-label" htmlFor="firstrun-model">{t.modelSelect}</label>
              <div className="firstrun-model-row">
                <select id="firstrun-model" value={model} onChange={(e) => setModel(e.target.value)} disabled={!!busy}>
                  <option value="qwen2.5:1.5b">{t.m15}</option>
                  <option value="qwen2.5:3b">{t.m3}</option>
                  <option value="qwen2.5:7b">{t.m7}</option>
                </select>
                <button className="firstrun-button" disabled={!!busy || !state.ollamaInstalled} onClick={pullModel}>
                  {busy === 'pull' ? <LoaderCircle className="spin" /> : <Download />}
                  {busy === 'pull' ? t.pulling : t.pull}
                </button>
              </div>
              {busy === 'pull' && (
                <div className="firstrun-pull">
                  <div><span>{t.pullProgress} · {pull?.status || t.pulling}</span><span>{pull?.total ? pullPercent + '%' : ''}</span></div>
                  <div className="firstrun-bar"><i style={{ width: (pull?.total ? pullPercent : 8) + '%' }} /></div>
                  {pull?.completed > 0 && <small>{Math.round(pull.completed / 1048576)} / {Math.round(pull.total / 1048576)} MB</small>}
                </div>
              )}
              {pulled && <div className="firstrun-done"><Check /> {t.pulled}: {pulled}</div>}
            </div>
          </section>
        </div>

        {error && <div className="firstrun-error"><strong>{t.error}:</strong> {error}</div>}
        <footer className="firstrun-foot">
          <p className="firstrun-privacy">{t.privacy} <span>{t.skipNote}</span></p>
          <div className="firstrun-actions">
            <button className="firstrun-button ghost" disabled={!!busy} onClick={() => complete(true)}>{t.skip}</button>
            <button className="firstrun-button primary" disabled={!!busy} onClick={() => complete(false)}>
              <Check /> {t.finish}
            </button>
          </div>
        </footer>
      </div>
    </div>
  )
}
