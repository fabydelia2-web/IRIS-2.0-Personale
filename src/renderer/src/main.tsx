import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import {
  Box,
  Activity,
  ArrowUp,
  ArrowUpRight,
  AudioLines,
  Brain,
  Camera,
  Check,
  ChevronRight,
  CircleStop,
  Clock3,
  Cpu,
  FileText,
  FolderOpen,
  Fullscreen,
  Layers,
  LoaderCircle,
  MemoryStick,
  Mic,
  MicOff,
  Minus,
  Monitor,
  NotebookPen,
  Orbit,
  Paperclip,
  Pause,
  Plus,
  ScanLine,
  Settings2,
  Sparkles,
  Square,
  Timer,
  Trash2,
  Volume2,
  WandSparkles,
  Workflow,
  X,
  PanelTop,
  ShieldCheck,
  Command,
  MessageSquare,
  Eye,
  Bot,
  Puzzle,
  Code2,
  Volume2 as VoiceIcon
} from 'lucide-react'
import { IrisPersonalService, api, boundedRead, clean, describe, execute, fmt } from './services/Iris-voice-ai'
import { getHistory, saveMessage, retrieveCoreMemory } from './services/iris-ai-brain'
import { left } from './services/agenda'
import { Agenda, Notes, Memory, Routines, Settings, Tools, Toggle } from './Panels'
import { Extensions, Development } from './Advanced'
import Sphere from './components/Sphere'
import { modes } from './Brains'
import { Providers } from './Providers'
import { FirstRun } from './FirstRun'
import { Network } from 'lucide-react'
import {Studio,useStudio,liveFrame} from './Studio'
import './theme.css'
import { Print3D } from './Print3D'
import { Telemetry, Nerves, Actions, RailSignals } from './Console'
import { Spectrum } from './components/Sphere'
const tabs = [
  ['home', 'Assistente', Orbit],
  ['notes', 'Note', NotebookPen],
  ['agenda', 'Agenda', Clock3],
  ['memory', 'Memoria', Brain],
  ['routine', 'Routine', Workflow],
  ['studio','Agenti',Bot],
  ['print3d', 'Stampa 3D', Box],
  ['nerves','Sistema nervoso',Activity],
  ['extensions', 'Estensioni', Puzzle],
  ['development', 'Sviluppo', Code2],
  ['tools', 'Strumenti', Layers],
  ['providers', 'Motori e API', Network],
  ['settings', 'Impostazioni', Settings2]
] as const
const rand = () => crypto.randomUUID()
const isToday = () => {
  const h = new Date().getHours()
  return h < 5 ? 'Buonanotte' : h < 13 ? 'Buongiorno' : h < 18 ? 'Buon pomeriggio' : 'Buonasera'
}
function App() {
  const [events, setEvents]=useState<{text:string,at:number}[]>([])
  const [runningTool,setRunningTool]=useState('')
  function logEvent(text){setEvents(old=>[{text,at:Date.now()},...old].slice(0,20))}
  const [tab, setTab] = useState('home'),
    [prefs, setPrefs] = useState({
      voice: true,
      pushToTalk: false,
      wake: false,
      micId: '',
      micName: '',
      outputId: '',
      outputName: '',
      chime: true,
      volume: 85,
      reduce: false,
      name: '',
      rate: 0
    }),
    [engine, setEngine] = useState<any>({ ready: false, reason: 'Avvio…' })
  const [providers, configure] = useState<any>({
    active: 'local',
    free: { port: 31415, model: 'auto' },
    club: { model: 'qwen/qwen3-32b' },
    fallback: true,
    voice: false
  })
  const [brains,setBrains] = useState<any>()
  const [activeBrain,indicate] = useState<any>()
  async function saveBrains(draft) {
    const saved = await api('brain-save',draft)
    setBrains(saved)
    hooks.brains = saved
    indicate(undefined)
  }
  const hub = brains && brains.mode !== 'legacy'
  const online = hub ? brains.mode !== 'local' : providers.active !== 'local'
  const serviceName =
    providers.active === 'free' ? 'FreeLLMAPI' : providers.active === 'club' ? 'Hack Club AI' : providers.active === 'custom' ? 'OpenAI-compatible' : engine.provider === 'openai-compatible' ? 'LM Studio' : 'Ollama'
  const [requestLabel, describeRequest] = useState('Elaboro sul PC…')
  async function selectEngine(draft) {
    const data = await api('seleziona-motore', draft)
    configure(data)
    hooks.providers = data
    return data
  }
  const [mode, setMode] = useState('off'),
    [speaking, talking] = useState(false),
    [busy, setBusy] = useState(false),
    [partial, part] = useState(''),
    [stream, setStream] = useState('')
  const [confirm, dialog] = useState<any>(),
    [notice, show] = useState(''),
    [draft, type] = useState(''),
    [file, attach] = useState<any>(),
    [shot, camera] = useState<any>()
  const [hidden, hide] = useState(false)
  const [inspect, preview] = useState(false),
    [screens, pickScreen] = useState<any[]>([]),
    [loadingFile, loading] = useState(false),
    [hover, drag] = useState(false)
  const [messages, record] = useState<any[]>([]),
    [stats, telemetry] = useState<any>({}),
    [data, store] = useState({ notes: [], facts: [], flows: [] }),
    [time, tick] = useState(Date.now()),
    [timers, schedule] = useState([])
  const [outputs, listOutputs] = useState<any[]>([])
  const [autonomia, setAutonomia] = useState(false)
  const [agentStep, setAgentStep] = useState<any>(null)
  const agentTimer = useRef<any>(null)
  const [mics, listMics] = useState<any[]>([]),
    [meter, measure] = useState(0),
    [peak, peakLevel] = useState(0),
    [probe, setProbe] = useState(false)
  const [vision, setVision] = useState<any>({
    running: false,
    active: false,
    private: false,
    reason: 'Spenta',
    window: {},
    lastText: '',
    scans: 0,
    skipped: 0
  })
  const [voiceCfg, setVoiceCfg] = useState<any>({
    provider: 'paola',
    fallback: true,
    openai: {},
    elevenlabs: {},
    azure: {},
    google: {}
  })
  const hooks = useRef<any>({
    busy: false,
    prefs,
    halt: false,
    speaking: false,
    confirm: null,
    timers: []
  }).current
  const level = useRef(0),
    last = useRef<any>(null),
    area = useRef<any>(null),
    video = useRef<any>(null),
    toastId = useRef<any>(null)
  const service = useRef<any>(null)
  function toast(text) {
    show(text)
    clearTimeout(toastId.current)
    toastId.current = setTimeout(() => show(''), 5500)
  }
  async function toggleAutonomia() {
    try {
      const status = await api('autonomia-set', !autonomia)
      const active = status?.active === true
      setAutonomia(active)
      toast(
        active
          ? 'Autonomia totale attiva: nessuna conferma. Stop/Esc sempre disponibile.'
          : 'Autonomia totale disattivata: conferme riattivate.'
      )
    } catch (e) {
      toast(clean(e))
    }
  }
  const studio=useStudio(toast,hooks)
  const [continuous,continuousUI]=useState(false)
  function resetContinuous(){
   hooks.continuous=false;hooks.questions=[];continuousUI(false)
  }
  async function continuousMode(on){
   resetContinuous();part('');clearProbe()
   iris.disconnect()
   if(!on)return
   if(hooks.prefs.wake)await change({wake:false})
   hooks.continuous=true;continuousUI(true)
   try{await iris.startMicrophone('command',hooks.prefs.micId)}catch(e){await errorMic(e)}
  }
  async function agenda(action?) {
    const next = await api('agenda', action)
    schedule(next)
    return next
  }
  const remind = ({ end, text }) => agenda({ op: 'add', end, text })
  const timer = (seconds) => remind({ end: Date.now() + seconds * 1000, text: '' })
  if (!service.current)
    service.current = new IrisPersonalService({
      verified: name=>hooks.confirmed?.add(name),
      state: setMode,
      measure: (v) => {
        measure(v)
        peakLevel((x) => Math.max(v, x))
      },
      lost: lostMic,
      error:toast,
      speaking: (v) => {
        hooks.speaking = v
        talking(v)
      },
      level: (v) => {
        level.current = v
      },
      timer,
      remind,
      halted: () => hooks.halt,
      onAutonomy: (status) => setAutonomia(status?.active === true)
    })
  const iris = service.current
  function ask(title, yes, no = () => {}, positive = 'Conferma') {
    if (hooks.confirm) return
    const resume = !!iris.stream && ['command', 'wake'].includes(iris.mode)
    if (resume) {
      part('')
      iris.listen('off')
    }
    hooks.confirm = { title, yes, no, positive, resume }
    dialog(hooks.confirm)
  }
  async function answer(ok) {
    if (!hooks.confirm) return
    const run = ok ? hooks.confirm.yes : hooks.confirm.no,
      resume = hooks.confirm.resume
    hooks.confirm = null
    dialog(null)
    try {
      await run()
    } catch (e) {
      toast(clean(e))
    } finally {
      if (resume && iris.mode === 'off') await restore()
    }
  }
  async function refresh() {
    const [notes, facts, { workflows }] = await Promise.all([
      api('get-notes'),
      retrieveCoreMemory(),
      api('load-workflows')
    ])
    const next = { notes, facts, flows: workflows }
    store(next)
    return next
  }
  async function change(values) {
    const next = { ...hooks.prefs, ...values }
    hooks.prefs = next
    setPrefs(next)
    await api('settings', next)
  }
  async function saveVoice(draft) {
    const cfg = await api('voce-salva', draft)
    setVoiceCfg(cfg)
    const basic = ['paola', 'gateway', 'windows'].includes(cfg.provider) ? cfg.provider : hooks.prefs.narrator || 'paola'
    if (hooks.prefs.narrator !== basic) {
      hooks.prefs = { ...hooks.prefs, narrator: basic }
      setPrefs(hooks.prefs)
    }
    return cfg
  }
  async function setVisionMode(on) {
    try {
      const s = await api(on ? 'vision-start' : 'vision-stop')
      setVision(s)
      toast(on ? 'Visione automatica attiva: analisi sul PC, finestre private escluse.' : 'Visione automatica disattivata.')
      return s
    } catch (e) {
      toast(clean(e))
    }
  }
  async function chooseMode(id) {
    try {
      if (id === 'chat') {
        if (hooks.continuous) await continuousMode(false)
        if (vision.running) await setVisionMode(false)
        setTab('home')
      } else if (id === 'voce') {
        setTab('home')
        if (!hooks.continuous) await continuousMode(true)
      } else if (id === 'visione') {
        setTab('home')
        if (!vision.running) await setVisionMode(true)
      } else if (id === 'agente') setTab('studio')
      else if (id === 'sviluppo') setTab('development')
    } catch (e) {
      toast(clean(e))
    }
  }
  async function scanMics() {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices()
      const audio = devices.filter((d) => d.kind === 'audioinput' && d.deviceId)
      const speakers = devices.filter((d) => d.kind === 'audiooutput' && d.deviceId)
      const output = speakers.find((d) => d.deviceId === 'default')?.label.replace(/^[^-]+ - /, '')
      const sinks = speakers
        .filter((d) => !['default', 'communications'].includes(d.deviceId))
        .map((d, i) => ({
          id: d.deviceId,
          name: d.label.replace(/ \([0-9a-f]{4}:[0-9a-f]{4}\)$/i, '') || 'Uscita ' + (i + 1)
        }))
      listOutputs([{ id: '', name: 'Predefinita di Windows' + (output ? ' · ' + output : '') }, ...sinks])
      if (hooks.speaking && hooks.prefs.outputId && !sinks.some((x) => x.id === hooks.prefs.outputId)) {
        iris.stopAllAudio()
        toast('Uscita audio scollegata. Seleziona un altro dispositivo in Impostazioni.')
      }
      const inputs = audio
        .filter((d) => !['default', 'communications'].includes(d.deviceId))
        .map((d, i) => ({
          id: d.deviceId,
          name: d.label.replace(/ \([0-9a-f]{4}:[0-9a-f]{4}\)$/i, '') || 'Microfono ' + (i + 1)
        }))
      const label = audio
        .find((d) => d.deviceId === 'default')
        ?.label.replace(/^[^-]+ - /, '')
        .replace(/ \([0-9a-f]{4}:[0-9a-f]{4}\)$/i, '')
      listMics([{ id: '', name: 'Predefinito di Windows' + (label ? ' · ' + label : '') }, ...inputs])
      if (iris.stream && iris.requested && !inputs.some((x) => x.id === iris.requested)) lostMic()
      return { inputs, sinks }
    } catch {
      toast('Elenco microfoni non disponibile. Riprova in Impostazioni.')
    }
  }
  function clearProbe() {
    clearTimeout(hooks.probeTimer)
    hooks.probe = false
    setProbe(false)
    measure(0)
  }
  function lostMic() {
    errorMic(
      'Microfono scollegato. Ascolto sospeso. Scegli un ingresso in Impostazioni e riattiva la voce.'
    )
  }
  async function errorMic(e) {
    resetContinuous()
    clearProbe()
    iris.disconnect()
    part('')
    await change({ wake: false })
    toast(clean(e))
  }
  async function switchMic(id) {
    const selection = mics.find((x) => x.id === id)
    if (!selection) return
    clearProbe()
    iris.disconnect()
    part('')
    peakLevel(0)
    await change({ micId: id, micName: id ? selection.name : '' })
    await restore()
  }
  function endProbe() {
    if (!hooks.probe) return
    peakLevel((p) => (p > 0.015 ? p : -1))
    clearProbe()
    iris.disconnect()
    restore()
  }
  async function testMic() {
    if (hooks.probe) return endProbe()
    if (hooks.busy || hooks.speaking || hooks.confirm || iris.mode === 'command' || iris.mode === 'loading')
      return
    iris.disconnect()
    hooks.probe = true
    setProbe(true)
    measure(0)
    peakLevel(0)
    hooks.probeTimer = setTimeout(endProbe, 10000)
    try {
      await iris.startMicrophone('probe', hooks.prefs.micId)
    } catch (e) {
      await errorMic(e)
    }
  }
  async function restore() {
    if(hooks.continuous&&!hooks.confirm&&!hooks.probe){
      if(!['loading','command'].includes(iris.mode))try{await iris.startMicrophone('command',hooks.prefs.micId)}catch(e){await errorMic(e)}
      return
    }
    if (hooks.busy || hooks.speaking || hooks.confirm || hooks.probe) return
    if (hooks.prefs.wake) {
      try {
        await iris.startMicrophone('wake', hooks.prefs.micId)
      } catch (e) {
        await errorMic(e)
      }
    } else if (iris.stream) iris.disconnect()
  }
  async function wake(v) {
    if(hooks.continuous)await continuousMode(false)
    if (hooks.probe) {
      clearProbe()
      iris.disconnect()
    }
    if (!v) {
      iris.disconnect()
      await change({ wake: false })
      part('')
      return
    }
    if (iris.mode === 'loading') return
    try {
      if (!hooks.busy && !hooks.speaking) await iris.startMicrophone('wake', hooks.prefs.micId)
      await change({ wake: true })
    } catch (e) {
      await errorMic(e)
    }
  }
  async function microphone() {
    if(hooks.continuous){await continuousMode(false);return}
    if (hooks.busy || hooks.confirm || iris.mode === 'loading') return
    if (hooks.probe) {
      clearProbe()
      iris.disconnect()
    }
    if (iris.mode === 'command') {
      await iris.listen('finish')
      return
    }
    iris.stopAllAudio()
    part('')
    try {
      await iris.startMicrophone('command', hooks.prefs.micId, hooks.prefs.sensitivity)
      if (hooks.prefs.pushToTalk && !hooks.pttHeld && iris.mode === 'command') await iris.listen('finish')
    } catch (e) {
      await errorMic(e)
    }
  }
  async function play(text) {
    if (hooks.probe || hooks.confirm) return
    if (hooks.speaking) {
      iris.stopAllAudio()
      await restore()
      return
    }
    if (iris.stream&&!hooks.continuous) await iris.listen('off')
    try {
      if (hooks.continuous) await iris.startMicrophone('wake', hooks.prefs.micId, hooks.prefs.sensitivity)
      await iris.speak(text, hooks.prefs)
    } catch (e) {
      toast(clean(e))
    } finally {
      if (!['command', 'loading'].includes(iris.mode) && !hooks.busy) await restore()
    }
  }
  function append(role, text, source = '') {
    const id = rand()
    record((old) => [...old, { role, text, source, id }].slice(-20))
    return id
  }
  async function attachOperations(id: string, start: number, confirmed: Set<string>) {
    // Metadata is optional. A late reply must never be attached to a subsequent turn.
    const end = Date.now()
    const ops = await boundedRead(api('tool-operations'), 'tool-operations')
    const operations = ops.filter(op => op.startedAt >= start && op.finishedAt <= end &&
      !op.dryRun && op.status !== 'approval_required').map(op => ({ ...op }))
    if (!operations.length) return
    for (const name of confirmed) {
      const matches = operations.filter(op => op.tool === name && op.status === 'ok')
      if (matches.length === 1) matches[0].verified = true
    }
    record(old => old.map(m => m.id === id ? { ...m, operations } : m))
  }
  function running(b) {
    setBusy(b)
    hooks.busy = b
    if (b) api('hud-status','Elaboro…')
  }
  async function done(text, vocal, source = '') {
    setStream('')
    api('hud-status', text, 'response')
    setRunningTool('')
    const start=hooks.turnStart
    hooks.turnStart=undefined
    const id = append('model', text, source)
    if (start) attachOperations(id, start, hooks.confirmed || new Set()).catch(e => {
      console.warn('Registro operazioni non disponibile', e)
      logEvent('Registro operazioni non disponibile')
    })
    try {
      await saveMessage('model', text, source)
      await refresh()
    } catch (e) {
      toast(clean(e))
    }
    running(false)
    if(hooks.continuous&&hooks.questions.length){const next=hooks.questions.shift();return send(next,null,true)}
    if (vocal && hooks.prefs.voice && !hooks.halt) await play(text)
    else { iris.stopAllAudio(); await restore() }
  }
  async function send(text, attachment = null, vocal = false, source = 'PC') {
    if (hooks.busy || hooks.confirm || (!text.trim() && !attachment)) return
    if (hooks.probe) {
      clearProbe()
      iris.disconnect()
    }
    hooks.confirmed = new Set()
    hooks.turnStart = Date.now()
    hooks.halt = false
    const agent=text.trim().match(/^(?:iris[, ]+)?agente (scrivi|cerca)[: ,]+(.+)/is)
    if(!attachment&&hooks.screen&&!agent){
      try{attachment=liveFrame(hooks.screen)}catch(e){toast(clean(e));await restore();return}
    }
    const connection = hooks.providers || { active: 'local' }
    indicate(undefined)
    const route = attachment || (vocal && !connection.voice) ? 'local' : connection.active
    describeRequest(
      hooks.brains && hooks.brains.mode !== 'legacy' ? modes[hooks.brains.mode] : route === 'local'
        ? 'Elaboro sul PC…'
        : route === 'free'
          ? 'Attendo FreeLLMAPI…'
          : route==='custom' ? 'Attendo il provider configurato…' : 'Attendo Hack Club AI…'
    )
    running(true)
    iris.stopAllAudio()
    part('')
    setStream('')
    setTab('home')
    if(hooks.continuous)await restore()
    else if (!hooks.prefs.wake && (iris.stream || iris.mode === 'loading')) iris.disconnect()
    else if (iris.stream) await iris.listen('off')
    text = text.trim() || 'Descrivi il contenuto in italiano.'
    append('user', (attachment ? '[' + attachment.name + '] ' : '') + text)
    try {
      if(!attachment&&agent){
        await saveMessage('user',text)
        await api('job-start',{kind:agent[1].toLowerCase()==='scrivi'?'write':'scan',prompt:agent[2]})
        return await done('Agente avviato. Trovi il lavoro in Agenti. Possiamo continuare a parlare.',vocal)
      }
      const r = await iris.turn(text, attachment, vocal, route, source)
      if (hooks.halt || r.cancelled) return await done(r.text || 'Risposta interrotta.', false)
      function confirmAction(action) {
        iris.stopAllAudio()
        setRunningTool('')
        api('hud-status','Apri IRIS per confermare la richiesta.')
        setStream('')
        running(false)
        ask(
          describe(action),
          async () => {
            running(true)
            try {
              setRunningTool(action[1]?.name || action[0])
              const reply = await execute(action, iris.hooks)
              if (reply?.action) return confirmAction(['gateway-tool', reply.action])
              await done(reply, vocal)
            } catch (e) {
              await done(clean(e), false)
            }
          },
          async () => {
            if (action[0]==='gateway-tool') await api('tool-reject',action[1].approvalId)
            await done('Operazione annullata.', false)
          },
          'Esegui'
        )
      }
      if (r.action) confirmAction(r.action)
      else await done(r.text, vocal, r.source)
    } catch (e) {
      await done('Non ho completato la richiesta. ' + clean(e), false)
    }
  }
  function submit() {
    if (hooks.busy) {
      hooks.halt = true
      iris.stopAllAudio()
      api('stop-chat')
      return
    }
    if (hooks.loadingFile || (!draft.trim() && !file)) return
    send(draft, file)
    type('')
    attach(null)
  }
  async function pick(kind, arg = null) {
    if (hooks.loadingFile) return
    hooks.loadingFile = true
    loading(true)
    setTab('home')
    try {
      if (kind === 'capture' && !arg) {
        const screens = await boundedRead(api('list-monitors'), 'list-monitors')
        if (!screens.length) throw Error('Nessuno schermo disponibile.')
        if (screens.length > 1) {
          pickScreen(screens)
          return
        }
        arg = screens[0].id
      }
      if (kind === 'camera') {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 1280 }, audio: false })
        camera(stream)
        return
      }
      if (kind === 'drop' && arg.size > 18e6) throw Error('Il limite è di 18 MB.')
      const f =
        kind === 'drop'
          ? await api('dropped-file', arg.name, await arg.arrayBuffer())
          : await api(kind, arg)
      if (f) {
        attach(f)
        area.current?.focus()
      }
    } catch (e) {
      toast(clean(e))
    } finally {
      hooks.loadingFile = false
      loading(false)
    }
  }
  function finishCamera(capture) {
    if (!shot) return
    if (capture && video.current?.videoWidth) {
      const v = video.current,
        canvas = document.createElement('canvas')
      canvas.width = v.videoWidth
      canvas.height = v.videoHeight
      canvas.getContext('2d').drawImage(v, 0, 0)
      attach({ name: 'Fotocamera', image: canvas.toDataURL('image/jpeg', 0.88).split(',')[1] })
    }
    shot.getTracks().forEach((x) => x.stop())
    camera(null)
  }
  useEffect(() => {
    if (shot && video.current) video.current.srcObject = shot
    return () => shot?.getTracks().forEach((x) => x.stop())
  }, [shot])
  useEffect(() => {
    let active = true
    const failed = (e:PromiseRejectionEvent)=>toast(clean(e.reason))
    window.addEventListener('unhandledrejection',failed)
    const unsub = window.iris.subscribe((m) => {
      switch (m.type) {
        case 'brains-updated':
          setBrains(m.config)
          break
        case 'brain':
          indicate(m)
          if (hooks.busy) describeRequest(m.name + ' · ' + m.model)
          break
        case 'hud-command':
          if (hooks.busy || hooks.confirm) api('hud-status','Richiesta in corso o conferma in attesa.')
          else send(m.text, null, false, 'HUD')
          break
        case 'hud-mic':
          hooks.hudMic = true
          microphone().then(()=>api('hud-status',iris.mode==='command'?'In ascolto…':'Microfono · '+iris.mode))
          break
        case 'hud-stop':
          hooks.hudMic = false
          hooks.halt = true
          hooks.questions = []
          iris.stopAllAudio()
          if (hooks.continuous) continuousMode(false)
          else if (iris.mode !== 'wake') iris.disconnect()
          if (hooks.confirm) answer(false)
          window.speechSynthesis.cancel()
          api('hud-status','Interrotto')
          break
        case 'notice':
          if(m.message)logEvent(m.message)
          break
        case 'agenda':
          if (Array.isArray(m.items)) schedule(m.items)
          break
        case 'notes':
        case 'memory':
          refresh().catch(() => {})
          break
        case 'watch-event':
          logEvent(m.text)
          break
        case 'watch-notice':
          if (!hooks.speaking && !hooks.busy && iris.mode !== 'command') {
            const notice = new SpeechSynthesisUtterance(m.text.slice(0,160))
            notice.lang = 'it-IT'
            notice.volume = 0.3
            window.speechSynthesis.speak(notice)
          }
          break
        case 'watch-approval':
          logEvent('Conferma richiesta · '+m.action)
          ask('Regola IRIS · confermi '+m.action+'?',()=>api('tool-approve',m.id),()=>api('tool-reject',m.id))
          break
        case 'engine':
          setEngine(m)
          break
        case 'vision':
          if (m.vision) setVision(m.vision)
          break
        case 'fallback':
          logEvent('Ripiego sul motore locale')
          describeRequest('API non disponibile. Riprovo sul PC…')
          toast(m.reason + ' Riprovo in locale.')
          break
        case 'visibility':
          window.dispatchEvent(new Event(m.hidden ? 'window:hidden' : 'window:shown'))
          hooks.hidden = m.hidden
          hide(m.hidden)
          break
        case 'token':
          if (!hooks.halt && m.prepareVoice && hooks.busy) iris.prepareVoice(m.text,hooks.prefs)
          if (!hooks.halt) setStream((prev) => prev + m.text)
          break
        case 'partial':
          if (iris.mode === 'command') part(m.text)
          break
        case 'wake':
          if (iris.mode !== 'wake') break
          if (hooks.speaking) iris.stopAllAudio()
          iris.mode = 'command'
          setMode('command')
          part('')
          setTab('home')
          iris.ring(hooks.prefs).catch((e) => toast(clean(e)))
          break
        case 'said':
          if (!['command', 'finish'].includes(iris.mode)) break
          part('')
          // Durante la riproduzione TTS il microfono è silenziato: ignora eventuali
          // trascrizioni residue per evitare interruzioni accidentali della voce.
          if (hooks.speaking) break
          iris.mode = 'off'
          setMode('off')
          if(hooks.continuous){
           if(/^(?:ferma ascolto|smetti di ascoltare|chiudi conversazione|disattiva microfono)$/i.test(m.text)){
            iris.stopAllAudio();continuousMode(false);toast('Ascolto continuo terminato');break
           }
           restore()
           if(hooks.busy){
            if(hooks.questions.length<3)hooks.questions.push(m.text)
            else toast('Tre domande in attesa. Attendi una risposta.')
            break
           }
          }
          send(m.text, null, true, hooks.hudMic ? 'HUD' : 'PC')
          hooks.hudMic = false
          break
        case 'empty':
          hooks.hudMic = false
          if (!['command', 'finish'].includes(iris.mode)) break
          part('')
          if(hooks.continuous){iris.mode='off';restore();break}
          toast('Nessuna frase rilevata. Riprova.')
          restore()
          break
        case 'voice-error':
          errorMic(m.text)
          break
        case 'autonomia':
          logEvent(m.active?'Autonomia attiva':'Conferme attive')
          setAutonomia(m.active === true)
          break
        case 'computer-step':
          setAgentStep(m)
          clearTimeout(agentTimer.current)
          if (!m.active) agentTimer.current = setTimeout(() => setAgentStep(null), 3000)
          break
      }
    })
    async function boot() {
      const [history, p, cfg, vst, vc, aut, hubConfig] = await Promise.all([
        getHistory(),
        api('get-settings'),
        api('motori'),
        api('vision-status'),
        api('voce-config'),
        api('autonomia-status'), api('brain-get')
      ])
      if (!active) return
      logEvent('Interfaccia inizializzata')
      setAutonomia(aut?.active === true)
      setBrains(hubConfig)
      hooks.brains = hubConfig
      configure(cfg)
      hooks.providers = cfg
      if (vst) setVision((old) => ({ ...old, ...vst }))
      if (vc) setVoiceCfg(vc)
      record(history.map((m) => ({ role: m.role, text: m.parts[0].text, source: m.source, id: rand() })))
      hooks.prefs = p
      setPrefs(p)
      await refresh()
      await agenda()
      const audio = await scanMics()
      if (audio && !p.audioSetup && !p.micId && !p.outputId) {
        const headset = (d) => /\bG435\b/i.test(d.name)
        const microphone = audio.inputs.find(headset)
        const speaker = audio.sinks.find(headset)
        await change({
          audioSetup: true,
          micId: microphone?.id || '',
          micName: microphone?.name || '',
          outputId: speaker?.id || '',
          outputName: speaker?.name || ''
        })
      }
      await restore()
    }
    navigator.mediaDevices.addEventListener('devicechange', scanMics)
    boot().catch((e) => toast(clean(e)))
    const alerts = new Set<string>()
    const readStats = () => boundedRead(api('system-stats'), 'system-stats').then(stats=>{
      if (!active) return
      telemetry(stats)
      for(const [key,limit,label] of [['ram',92,'RAM'],['vram',95,'VRAM']] as const){
        if(stats[key]>limit){
          if(!alerts.has(key)) logEvent(label+' oltre il '+limit+'%')
          alerts.add(key)
        } else alerts.delete(key)
      }
    }).catch(e=>{
      if (!active) return
      telemetry({})
      console.warn('Telemetria non disponibile', e)
    })
    api('status').then(setEngine).catch(e=>toast(clean(e)))
    if (!document.hidden && !hooks.hidden) readStats()
    const t = setInterval(() => { if (!document.hidden && !hooks.hidden) tick(Date.now()) }, 500),
      f = setInterval(() => { if (!document.hidden && !hooks.hidden) readStats() }, 2800)
    return () => {
      active = false
      unsub()
      window.removeEventListener('unhandledrejection',failed)
      navigator.mediaDevices.removeEventListener('devicechange', scanMics)
      clearTimeout(hooks.probeTimer)
      clearInterval(t)
      clearInterval(f)
      iris.disconnect()
    }
  }, [])
  useEffect(() => {
    if (!timers.length || hooks.notifying) return
    const ended = timers.filter((t) => !t.notified && time >= t.end)
    if (!ended.length) return
    hooks.notifying = true
    const msg =
      ended.length > 1
        ? 'Hai ' + ended.length + ' avvisi in Agenda.'
        : ended[0].text
          ? 'Hai un promemoria in Agenda.'
          : 'Tempo scaduto. Il timer è terminato.'
    agenda({ op: 'ack', ids: ended.map((t) => t.id) })
      .then(() => {
        toast(ended.length === 1 && ended[0].text ? 'Promemoria · ' + ended[0].text : msg)
        api('notify', msg)
        if (
          !hooks.speaking &&
          !hooks.busy &&
          !hooks.confirm &&
          !hooks.probe &&
          hooks.prefs.voice &&
          iris.mode !== 'command' &&
          iris.mode !== 'loading'
        )
          play(msg)
      })
      .catch((e) => toast(clean(e)))
      .finally(() => {
        hooks.notifying = false
      })
  }, [time, timers])
  useEffect(() => {
    document.querySelector('main')?.scrollTo(0, 0)
    if (tab !== 'settings') endProbe()
    else scanMics()
  }, [tab])
  useEffect(() => {
    last.current?.scrollIntoView({ block: 'end' })
  }, [messages, stream, tab, busy])
  useEffect(() => {
    const key = (e) => {
      if (e.key === 'Escape') {
        if (inspect) preview(false)
        else if (screens.length) pickScreen([])
        else if (shot) finishCamera(false)
        else if (agentStep?.active) {
          hooks.halt = true
          api('computer-stop').catch(() => {})
          toast('Ho fermato il controllo del PC.')
        }
        else if (hooks.confirm) answer(false)
        else if (hooks.continuous) {iris.stopAllAudio();continuousMode(false)}
        else if (hooks.busy) submit()
        else if (hooks.speaking) {
          iris.stopAllAudio()
          restore()
        } else if (hooks.probe) endProbe()
        else if (iris.mode === 'command') {
          part('')
          restore()
        } else setTab('home')
      }
      if (
        e.ctrlKey &&
        e.key.toLowerCase() === 'm' &&
        !shot &&
        !hooks.confirm &&
        !inspect &&
        !screens.length
      ) {
        e.preventDefault()
        setTab('home')
        microphone()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const preset = (text) => {
    type(text)
    area.current?.focus()
  }
  const next = timers.find((t) => t.end > time),
    expired = timers.filter((t) => t.end <= time)
  const p = {
    ...data,
    studio,
    providers, brains, saveBrains,
    selectEngine,
    busy,
    openProviders: () => setTab('providers'),
    goHome: () => setTab('home'),
    agenda,
    timers,
    time,
    reload: refresh,
    ask,
    toast,
    prefs,
    change,
    engine,
    mic: wake,
    audio: {
      outputs,
      speaking,
      mics,
      switchMic,
      probe,
      testMic,
      meter,
      peak,
      scanMics,
      mode,
      locked: busy || speaking || mode === 'loading' || mode === 'command'
    },
    testVoice: () => play('Ciao, sono Iris. Sono pronta ad aiutarti.'),
    go: (s) => send(s),
    pick,
    voiceCfg,
    saveVoice,
    vision,
    setVisionMode,
    chooseMode
  }
  const visual = busy?'thinking':speaking?'talking':mode==='command'||continuous?'listening':'idle'
  const label = continuous?(busy?'Elaboro e ascolto':speaking?'Parlo e ascolto':'Ti ascolto · continuo'):
    mode === 'loading'
      ? 'Attivazione…'
      : mode === 'command'
        ? 'Ti ascolto'
        : busy
          ? 'Sto pensando…'
          : speaking
            ? 'Sto parlando'
            : mode === 'wake'
              ? 'In ascolto di “Hey IRIS”'
              : 'Pronta'
  const activeMode =
    tab === 'studio'
      ? 'agente'
      : tab === 'development'
        ? 'sviluppo'
        : continuous
          ? 'voce'
          : vision.running
            ? 'visione'
            : 'chat'
  return (
    <div className={'shell'+(autonomia?' autonomous':'')+(prefs.reduce?' reduce':'')} data-panel={tab}>
      <header className="bar">
        <div className="brand">
          <svg viewBox="0 0 42 42" className="sigil" fill="none" stroke="currentColor"><circle cx="21" cy="21" r="19" strokeDasharray="32 5 10 5 25 6"/>{[0,60,120].map(a=><ellipse key={a} cx="21" cy="21" rx="8" ry="15" transform={'rotate('+a+' 21 21)'}/>)}<circle cx="21" cy="21" r="3" fill="white"/></svg>
          <strong>IRIS</strong>
          <small>2.0</small>
          <span className="sep" />
          <span>Neural OS</span>
        </div>
        <div className="grow" />
        <button className={'livecontrol '+(studio.live?'active':'')} onClick={()=>studio.live?studio.stopLive():setTab('studio')}><Monitor/>{studio.live?'Ferma diretta':'Schermo'}</button>
        <button disabled={!continuous&&(busy||speaking||mode==='loading'||probe)} className={'livecontrol '+(continuous?'active':'')} onClick={()=>continuousMode(!continuous)}><Mic/>{continuous?'Ferma ascolto':'Ascolto continuo'}</button>
        {studio.tasks.some(t=>t.running)&&<button className="livecontrol" onClick={()=>setTab('studio')}><Bot/>{studio.tasks.filter(t=>t.running).length}</button>}
        {timers.length > 0 && (
          <button
            className={'upcoming ' + (expired.length ? 'due' : '')}
            onClick={() => setTab('agenda')}
            title="Apri agenda"
          >
            <Clock3 />
            {expired.length
              ? expired.length + ' in agenda'
              : next?.text
                ? fmt(next.end)
                : left(next?.end, time)}
          </button>
        )}
        {brains && <select className="brain-switch" aria-label="Cambio rapido cervello" disabled={busy}
          value={brains.mode} title={modes[brains.mode]}
          onChange={e=>saveBrains({mode:e.target.value}).catch(e=>toast(clean(e)))}>
          <option value="legacy">Singolo</option><option value="local">Locale / LAN</option>
          <option value="free">Multi-API Free</option><option value="hybrid">Ibrido</option>
        </select>}
        <button
          className={'engine ' + (online ? 'online' : engine.ready ? '' : 'wait')}
          title={
            hub ? activeBrain?.model || modes[brains.mode] : online
              ? serviceName + ' · ' + providers[providers.active].model
              : 'Scegli il motore e configura le API'
          }
          onClick={() => setTab('providers')}
        >
          <i />
          {hub ? activeBrain?.name || 'Cervelli' : online
            ? serviceName
            : engine.ready
              ? 'AI locale'
              : engine.reason?.includes('Avvio')
                ? 'Avvio AI'
                : 'Motori e API'}
        </button>
        <span className="sep" />
        <span className="date">
          {new Date(time).toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short' })}
        </span>
        <b className="clock">{fmt(time)}</b>
        <div className="window">
          {([
            ['min', Minus, 'Riduci'],
            ['max', Square, 'Ingrandisci'],
            ['close', X, 'Chiudi']
          ] as const).map(([id, I, t]) => (
            <button tabIndex={-1} title={t} key={id} onClick={() => window.iris.control(id)}>
              <I />
            </button>
          ))}
        </div>
      </header>
      {agentStep && (
        <div
          className={'agentstep ' + (agentStep.active ? 'live' : agentStep.phase === 'done' ? 'done' : '')}
          role="status"
          aria-live="polite"
        >
          <Bot />
          <span>
            <b>
              Agente Computer · Step {agentStep.step}/{agentStep.maxSteps}
            </b>
            {agentStep.detail ? ' · ' + agentStep.detail : ''}
          </span>
          {agentStep.active && (
            <button
              className="agentstop"
              onClick={() => {
                hooks.halt = true
                api('computer-stop').catch(() => {})
                toast('Ho fermato il controllo del PC.')
              }}
            >
              Annulla (Esc)
            </button>
          )}
        </div>
      )}
      <div className="content">
        <nav>
          <div className="railLinks">
          {tabs.map(([id, n, I]) => (
            <button
              key={id}
              className={tab === id ? 'navactive' : ''}
              title={n} aria-label={n}
              aria-current={tab === id ? 'page' : undefined}
              onClick={() => setTab(id)}
            >
              <I />
              <span>{n}</span>
            </button>
          ))}
          </div>
          <RailSignals engine={engine} stats={stats} />
        <button
          className={'livecontrol autonomy ' + (autonomia ? 'active' : '')}
          aria-label="Autonomia totale" aria-pressed={autonomia}
          title={
            autonomia
              ? 'Autonomia totale attiva: nessuna conferma (Zero Autorizzazioni). Clicca per riattivare le conferme.'
              : 'Attiva Autonomia totale (Zero Autorizzazioni): esegue senza conferme. Stop/Esc sempre disponibile.'
          }
          onClick={toggleAutonomia}
        >
          <ShieldCheck />
          <span>Autonomia totale</span>
          <i aria-hidden="true" />
        </button>
        </nav>
        <div className="workspace">
      <div className="modebar" role="group" aria-label="Modalità operative">
        <span className="modelabel">Modalità</span>
        {([
          ['chat', 'Chat', MessageSquare],
          ['voce', 'Voce continua', AudioLines],
          ['visione', 'Visione', Eye],
          ['agente', 'Agenti', Bot],
          ['sviluppo', 'Sviluppo', Code2]
        ] as const).map(([id, name, I]) => (
          <button
            key={id}
            className={'modebtn ' + (activeMode === id ? 'on' : '') + (continuous && id === 'voce' ? ' pink' : '')}
            aria-pressed={activeMode === id}
            title={'Modalità ' + name}
            onClick={() => chooseMode(id)}
          >
            <I />
            {name}
          </button>
        ))}
        <div className="grow" />
        <div className={'modestate ' + (vision.running ? 'live' : '')} aria-live="polite">
          <span className="dot" />
          {vision.running ? (
            vision.private ? (
              <span>
                Visione attiva · <b>contesto privato</b>, acquisizione sospesa
              </span>
            ) : vision.active ? (
              <span>
                Visione attiva · <b>{(vision.window?.title || vision.window?.process || 'schermo').slice(0, 60)}</b>
              </span>
            ) : (
              <span>
                Visione attiva · <b>{String(vision.reason || 'in attesa').slice(0, 70)}</b>
              </span>
            )
          ) : continuous ? (
            <span>
              Ascolto continuo · <b>parla quando vuoi</b>
            </span>
          ) : (
            <span>
              <b>{label}</b>
            </span>
          )}
        </div>
      </div>
        <main key="panels">
          {tab==='nerves'&&<Nerves events={events}/>}
          {tab === 'home' && (
            <div className={'home '+(messages.length||busy?'inSession':'standby')}>
              <section className="presence">
                <div className="hello">
                  <span className="eyebrow">
                    <span />
                    {label}
                    <span />
                  </span>
                  <h1>
                    {isToday()}
                    {prefs.name ? ', ' + prefs.name : ''}
                    <em>.</em> <span>Come posso aiutarti?</span>
                  </h1>
                </div>
                <div className="visual">
                  {!hidden && <Sphere active={visual} level={level} reduce={prefs.reduce} />}
                </div>
                <div className="miczone">

                  <div className="heard">
                    {partial ||
                      (mode === 'command'
                        ? 'Parla in italiano. Fai una pausa per inviare.'
                        : mode === 'wake'
                          ? 'Di’ “Hey IRIS”, poi aspetta «Ti ascolto».'
                          : busy
                            ? 'Puoi interrompere con Esc.'
                            : speaking
                              ? 'Premi Esc per interrompere.'
                              : (prefs.micName?.includes('G435') ? 'G435 · ' : '') +
                                'Premi il microfono o usa Ctrl + M')}
                  </div>
                </div>
              </section>
              <section
                className={'chat' + (hover ? ' hoverdrop' : '')}
                onDragOver={(e) => {
                  e.preventDefault()
                  if (e.dataTransfer.types.includes('Files')) drag(true)
                }}
                onDragLeave={(e) => {
                  if (!(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget)) drag(false)
                }}
                onDrop={(e) => {
                  e.preventDefault()
                  drag(false)
                  if (e.dataTransfer.files.length !== 1) return toast('Trascina un solo file per volta.')
                  pick('drop', e.dataTransfer.files[0])
                }}
              >
                {hover && (
                  <div className="dropzone">
                    <Paperclip />
                    Rilascia il file qui
                  </div>
                )}
                <div className="chathead">
                  <div className="bubbleIcon">
                    <AudioLines />
                  </div>
                  <h2 className="grow">Conversazione</h2>
                  <div className="inline wake">Hey IRIS <Toggle label="Attiva Hey IRIS" on={prefs.wake} change={wake}/></div>
                  <button
                    className="icon"
                    title="Cancella conversazione"
                    disabled={!messages.length || busy}
                    onClick={() =>
                      ask(
                        'Cancellare la cronologia della conversazione? Note e memoria non cambieranno.',
                        async () => {
                          await api('clear-history')
                          record([])
                        }
                      )
                    }
                  >
                    <Trash2 />
                  </button>
                </div>
                <div className="history">
                  {!messages.length && !busy ? (
                    <div className="welcome">
                      <div className="examples">
                        {([
                          [NotebookPen, 'Prendi una nota', 'Crea una nota: '],
                          [Brain, 'Ricorda una preferenza', 'Ricorda che '],
                          [Timer, 'Avvia un timer di 5 minuti', 'Timer di 5 minuti'],
                          [Activity, 'Controlla lo stato del PC', 'Stato del PC']
                        ] as const).map(([I, t, s], i) => (
                          <button key={t} onClick={() => (i < 2 ? preset(s) : send(s))}>
                            <I />
                            <span>{t}</span>
                            <ArrowUpRight />
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <>
                      {messages.map((x, i) => (
                        <div key={x.id} className={'msg ' + x.role}>
                          {x.role === 'user' ? (
                            <div className="usermsg">{x.text}</div>
                          ) : (
                            <>
                              <div className="by">
                                <img src="iris.png" />
                                IRIS
                                {x.source && <small title={x.source}>{x.source}</small>}
                                <button
                                  className="icon"
                                  disabled={busy}
                                  title="Leggi ad alta voce"
                                  onClick={() => play(x.text)}
                                >
                                  <Volume2 />
                                </button>
                              </div>
                              {x.source && <details className="routing-detail"><summary>Modello e motivo della scelta</summary><p>{x.source}</p></details>}
                              <Actions ops={x.operations}/>
                              <div className="md">
                                <Markdown
                                  remarkPlugins={[remarkGfm]}
                                  components={{
                                    img: () => null,
                                    a: ({ children }) => <span>{children}</span>
                                  }}
                                >
                                  {String(x.text ?? '').replace(/^(\s*\d+)\.\s*$/, '$1\\.')}
                                </Markdown>
                              </div>
                            </>
                          )}
                        </div>
                      ))}
                      {busy && (
                        <div className="msg model">
                          <div className="by">
                            <img src="iris.png" />
                            IRIS
                          </div>
                          {runningTool&&<div className="actionCard processing" role="status"><Layers/> {runningTool} · In esecuzione</div>}
                          <div className={runningTool?'draft':'draft processing'}>
                            {stream || (
                              <>
                                <LoaderCircle className="spin" /> {requestLabel}
                              </>
                            )}
                          </div>
                        </div>
                      )}
                      <div ref={last} />
                    </>
                  )}
                </div>
                <div className="dock">
                  {loadingFile && (
                    <div className="attached">
                      <LoaderCircle className="spin" />
                      Lettura in corso…
                    </div>
                  )}
                  {file && !loadingFile && (
                    <div className="attached">
                      <button
                        className="filepreview"
                        title="Anteprima allegato"
                        onClick={() => preview(true)}
                      >
                        {file.image ? <img src={'data:image/jpeg;base64,' + file.image} /> : <FileText />}
                        <span>
                          {file.name}
                          {file.total ? ' · ' + file.pages + '/' + file.total + ' pagine' : ''}
                          {file.truncated ? ' · testo parziale' : ''}
                        </span>
                        <ArrowUpRight />
                      </button>
                      <button className="icon" title="Rimuovi" onClick={() => attach(null)}>
                        <X />
                      </button>
                    </div>
                  )}
                  <div className="composer">

                    <textarea
                      ref={area}
                      rows={2}
                      placeholder="Scrivi a IRIS…"
                      value={draft}
                      maxLength={4000}
                      onChange={(e) => type(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                          e.preventDefault()
                          submit()
                        }
                      }}
                    />
                    <div className="row">
                      {([
                        ['select-file', Paperclip, 'Allega immagine, PDF, Word o testo'],
                        ['capture', Monitor, 'Cattura schermo'],
                        ['camera', Camera, 'Fotocamera']
                      ] as const).map(([k, I, t]) => (
                        <button key={k} className="icon" title={t} onClick={() => pick(k)}>
                          <I />
                        </button>
                      ))}
                      <div className="grow" />
                      {!hidden && <Spectrum active={visual} level={level} reduce={prefs.reduce}/>}
                  <div className="controlgroup">
                    <div className="side">
                      <button
                        className={'round ' + (prefs.voice ? 'on' : '')}
                        title={speaking ? 'Interrompi audio' : 'Leggi le risposte vocali'}
                        aria-label="Voce"
                        onClick={() => {
                          if (speaking) {
                            iris.stopAllAudio()
                            restore()
                          } else change({ voice: !prefs.voice })
                        }}
                      >
                        {speaking ? <CircleStop /> : prefs.voice ? <Volume2 /> : <Pause />}
                      </button>
                    </div>
                    <button
                      className={'mic ' + visual}
                      disabled={mode === 'loading'}
                      title="Parla con IRIS · Ctrl+M"
                      onPointerDown={(e) => { if (!busy && prefs.pushToTalk) { hooks.pttHeld = true; e.currentTarget.setPointerCapture(e.pointerId); microphone() } }}
                      onPointerUp={() => { hooks.pttHeld = false; if (prefs.pushToTalk && iris.mode === 'command') iris.listen('finish') }}
                      onPointerCancel={() => { hooks.pttHeld = false; if (prefs.pushToTalk && iris.mode === 'command') iris.listen('finish') }}
                      onClick={() => (busy ? submit() : prefs.pushToTalk ? undefined : microphone())}
                    >
                      {busy ? (
                        <Square fill="currentColor" />
                      ) : mode === 'command' ? (
                        <AudioLines />
                      ) : mode === 'loading' ? (
                        <LoaderCircle className="spin" />
                      ) : (
                        <Mic />
                      )}
                    </button>
                    <div className="side">
                      <button className="round" title="Analizza lo schermo" onClick={() => pick('capture')}>
                        <ScanLine />
                      </button>
                    </div>
                  </div>
                      <button
                        className="send"
                        title={busy ? 'Interrompi' : 'Invia'}
                        disabled={!busy && (loadingFile || (!draft.trim() && !file))}
                        onClick={submit}
                      >
                        {busy ? <Square fill="currentColor" /> : <ArrowUp />}
                      </button>
                    </div>
                  </div>
                  <div className="private">
                    <ShieldCheck />{' '}
                    {hub && brains.mode === 'free' && (file || studio.live) ? 'Per gli allegati scegli Solo Locale o Ibrido' : studio.live?'Diretta · analisi locale o LAN':file
                      ? 'Allegato analizzato in locale o LAN'
                      : hub ? online ? 'Chat, voce e risultati degli strumenti via API' : 'Elaborazione locale / LAN' : online
                        ? serviceName +
                          (providers.voice
                            ? ' · Chat e voce trascritta online'
                            : ' · Chat online, voce locale')
                        : 'Chat e memoria su questo PC'}
                  </div>
                </div>
              </section>
            </div>
          )}
          <div style={{ display: tab === 'notes' ? 'contents' : 'none' }}>
            <Notes {...p} />
          </div>
          {tab === 'agenda' && <Agenda {...p} />}
          {tab === 'memory' && <Memory {...p} />}
          {tab === 'routine' && <Routines {...p} />}
          {tab === 'providers' && <Providers {...p} />}
          {tab === 'settings' && <Settings {...p} />}
          {tab === 'print3d' && <Print3D />}
          {tab==='studio'&&<Studio {...p}/>}
          {tab === 'extensions' && <Extensions {...p} />}
          {tab === 'development' && <Development {...p} />}
          {tab === 'tools' && <Tools {...p} />}
        </main>
        </div>
        <Telemetry busy={busy||!!confirm} stats={stats} events={events} navigate={setTab} hidden={hidden}/>
      </div>

      {notice && (
        <div className="toast" role="status">
          {notice}
          <button className="icon" title="Chiudi" onClick={() => show('')}>
            <X />
          </button>
        </div>
      )}
      {confirm && (
        <div className="backdrop">
          <div className="sheet modal" role="dialog" aria-modal="true">
            <div className="spark">
              <ShieldCheck />
            </div>
            <h2>Confermi l’azione?</h2>
            <p>{confirm.title}</p>
            <div className="inline">
              <button className="secondary" autoFocus onClick={() => answer(false)}>
                Annulla
              </button>
              <button className="primary" onClick={() => answer(true)}>
                <Check />
                {confirm.positive}
              </button>
            </div>
          </div>
        </div>
      )}
      {inspect && file && (
        <div className="backdrop">
          <div className="sheet modal preview" role="dialog" aria-modal="true">
            <div className="row">
              <h2 className="grow">{file.name}</h2>
              <button className="icon" title="Chiudi anteprima" onClick={() => preview(false)}>
                <X />
              </button>
            </div>
            {file.image ? <img src={'data:image/jpeg;base64,' + file.image} /> : <pre>{file.content}</pre>}
            <div className="quiet">
              {file.truncated
                ? 'Testo parziale. Limite di 14.000 caratteri e 45 pagine per i PDF.'
                : 'IRIS analizzerà l’allegato sul PC quando invii il messaggio.'}
            </div>
          </div>
        </div>
      )}
      {screens.length > 0 && (
        <div className="backdrop">
          <div className="sheet modal" role="dialog" aria-modal="true">
            <h2>Quale schermo vuoi allegare?</h2>
            <p>IRIS si nasconderà per lo scatto. Puoi controllare l’immagine prima di inviarla.</p>
            <div className="stack">
              {screens.map((d) => (
                <button
                  key={d.id}
                  className="secondary"
                  onClick={() => {
                    pickScreen([])
                    pick('capture', d.id)
                  }}
                >
                  <Monitor />
                  <span className="grow">{d.name}</span>
                  {d.size}
                </button>
              ))}
            </div>
            <div className="inline">
              <button className="secondary" onClick={() => pickScreen([])}>
                Annulla
              </button>
            </div>
          </div>
        </div>
      )}
      {shot && (
        <div className="backdrop">
          <div className="sheet modal preview">
            <h2>Fotocamera</h2>
            <video autoPlay muted playsInline ref={video} />
            <div className="inline">
              <button className="secondary" onClick={() => finishCamera(false)}>
                Annulla
              </button>
              <button className="primary" onClick={() => finishCamera(true)}>
                <Camera />
                Scatta e allega
              </button>
            </div>
          </div>
        </div>
      )}
      <FirstRun />
    </div>
  )
}
createRoot(document.getElementById('root')).render(<App />)
import './panels.css'
import './console.css'
