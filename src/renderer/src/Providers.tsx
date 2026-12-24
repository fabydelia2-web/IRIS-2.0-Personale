import React, { useState } from 'react'
import {
  Cpu,
  Server,
  Cloud,
  ShieldCheck,
  Check,
  ArrowUpRight,
  RefreshCw,
  KeyRound,
  LoaderCircle,
  Trash2,
  ArrowRight
} from 'lucide-react'
import { api, clean } from './services/Iris-voice-ai'
import { Toggle } from './Panels'
import './providers.css'
import { BrainPanel } from './Brains'

const items = [
  ['local', 'Locale', 'Modelli su questo PC', Cpu],
  ['custom', 'OpenAI-compatible', 'Ollama, LM Studio o API compatibile configurabile', Server],
  ['free', 'FreeLLMAPI', 'Gateway di tashfeenahmed · GitHub', Server],
  ['club', 'Hack Club AI', 'Chat gratuita con quota giornaliera', Cloud]
] as const
export function Providers({ brains, saveBrains, engine, providers, selectEngine, toast, goHome, busy, ask }) {
  const [id, choose] = useState(providers.active)
  const [draft, edit] = useState({
    ...providers[providers.active],
    key: '',
    voice: providers.voice,
    fallback: providers.fallback
  })
  const [models, setModels] = useState<string[]>([]),
    [pending, run] = useState(''),
    [note, feedback] = useState<any>()
  const local = id === 'local',
    free = id === 'free',
    compatible = id === 'custom',
    current = providers.active === id
  const locked = !!pending || busy
  const title = items.find((x) => x[0] === id)?.[1]
  const saved = providers[id]?.hasKey
  const automatic = free ? ['auto', 'auto:fast', 'auto:smart', 'auto:reliable', 'auto:balanced'] : []
  function pick(k) {
    choose(k)
    edit({
      ...providers[k],
      key: '',
      fallback: providers.fallback,
      voice: k === providers.active && providers.voice
    })
    feedback(null)
    setModels([])
  }
  function field(x) {
    edit({ ...draft, ...x })
    feedback(null)
  }
  async function action(kind) {
    if (locked) return
    run(kind)
    feedback(null)
    const payload = {
      id,
      model: String(draft.model || '').trim(),
      port: Number(draft.port),
      baseUrl: String(draft.baseUrl || '').trim(),
      key: draft.key.trim(),
      voice: draft.voice,
      fallback: draft.fallback
    }
    try {
      if (kind === 'gateway') {
        await api('apri-gateway')
        feedback({
          message:
            'Apri il pannello di FreeLLMAPI dalla sua icona vicino all’orologio. Controlla la porta e i modelli disponibili.'
        })
      } else if (kind === 'catalog') {
        const list = await api('catalogo-api', payload)
        setModels(list)
        feedback({
          message: list.length
            ? list.length + ' modelli trovati. Scegline uno dall’elenco.'
            : 'Servizio raggiunto. Non ci sono modelli pronti. Controlla le chiavi nel pannello del servizio.'
        })
      } else if (kind === 'probe') {
        const source = await api('prova-api', payload)
        feedback({ message: 'Risposta ricevuta da ' + source })
      } else if (kind === 'retry') {
        const data = await api('status', true)
        feedback({ message: data.ready ? data.model + ' è disponibile.' : data.reason, bad: !data.ready })
      } else {
        const data = await selectEngine({ ...payload, forget: kind === 'forget' })
        edit({ ...data[id], key: '', fallback: data.fallback, voice: data.voice })
        if (kind === 'forget') {
          feedback({ message: 'Chiave rimossa da IRIS.' })
          return
        }
        toast('Motore attivo · ' + title)
        goHome()
      }
    } catch (e) {
      feedback({ message: clean(e), bad: true })
    } finally {
      run('')
    }
  }
  return (
    <section className="page providers">
      <div className="heading">
        <div>
          <h1>Motori e API</h1>
          <p>Scegli dove elaborare le tue domande.</p>
        </div>
        {!local && providers.active !== 'local' && (
          <button
            className="secondary"
            disabled={locked}
            onClick={async () => {
              try {
                await selectEngine({ id: 'local' })
                goHome()
              } catch (e) {
                toast(clean(e))
              }
            }}
          >
            <Cpu />
            Usa locale
          </button>
        )}
      </div>
      <BrainPanel engine={engine} brains={brains} saveBrains={saveBrains} busy={busy} />
      {brains?.mode === 'legacy' && <div className="providercolumns">
        <div className="stack">
          {items.map(([k, label, desc, Icon]) => (
            <button
              type="button"
              disabled={!!pending}
              className={'sheet providerpick ' + (k === id ? 'picked' : '')}
              aria-pressed={id === k}
              key={k}
              onClick={() => pick(k)}
            >
              <div className="providericon">
                <Icon />
              </div>
              <div className="grow">
                <b>{label}</b>
                <p>{desc}</p>
              </div>
              {k === providers.active && (
                <span className="enabledlabel">
                  <Check />
                  Attivo
                </span>
              )}
            </button>
          ))}
          <div className="sheet privacytip">
            <h2>
              <ShieldCheck />
              Dati sul PC
            </h2>
            <p>
              Microfono, note, ricordi, comandi e allegati vengono elaborati localmente. Il testo che
              includi in una domanda online raggiunge il servizio scelto.
            </p>
          </div>
        </div>
        <div className="stack">
          <div className="sheet settingsform providerform">
            <div className="row">
              <h2 className="grow">
                {local ? <Cpu /> : free ? <Server /> : <Cloud />}
                {title}
              </h2>
              {free && (
                <button
                  type="button"
                  disabled={locked}
                  className="secondary"
                  onClick={() => action('gateway')}
                >
                  Apri FreeLLMAPI
                  <ArrowUpRight />
                </button>
              )}
            </div>
            {local ? (
              <>
                <p>Ollama, LM Studio e server locali OpenAI-compatible</p>
                <p className="quiet">
                  Le risposte vengono generate su questo computer. Nessuna chiave richiesta. Il
                  riconoscimento vocale resta disponibile anche quando selezioni un’API; i risultati degli strumenti PC rimangono locali.
                </p>
                <p className="quiet">{engine.ready ? 'Modello disponibile sul PC.' : engine.reason}</p>
                {!!engine.models?.length && (
                  <label>
                    Modello locale rilevato
                    <select
                      aria-label="Modello locale"
                      value={engine.fixedModel || 'auto'}
                      disabled={locked}
                      onChange={async (e) => {
                        try {
                          await api('seleziona-modello-locale', e.target.value)
                        } catch (error) {
                          feedback({ message: clean(error), bad: true })
                        }
                      }}
                    >
                      <option value="auto">Automatico · scelta per richiesta</option>
                      {engine.models.map((m) => (
                        <option key={m.provider + ':' + m.id} value={m.provider + ':' + m.id}>
                          {m.id} · {m.provider === 'ollama' ? 'Ollama' : 'LM Studio / OpenAI-compatible'}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <p className="quiet">
                  I modelli Visione sono riservati alle immagini. Il blocco manuale vale per le richieste
                  testuali; ogni risposta riporta il modello effettivo e il motivo.
                </p>
                {engine.rankings && (
                  <details>
                    <summary>Classifica automatica · stime per RTX 5070</summary>
                    {Object.entries(engine.rankings).map(([task, rows]: any) => (
                      <div key={task}>
                        <strong>
                          {
                            {
                              chat: 'Conversazione',
                              coding: 'Codice',
                              planning: 'Pianificazione',
                              vision: 'Visione',
                              voice: 'Voce'
                            }[task]
                          }
                        </strong>
                        <ol>
                          {rows.map((r) => (
                            <li key={r.id}>
                              {r.id} · {r.score} punti — {r.reason}
                            </li>
                          ))}
                        </ol>
                        {!rows.length && <p>Nessun modello compatibile.</p>}
                      </div>
                    ))}
                  </details>
                )}
                <button className="secondary" disabled={locked} onClick={() => action('retry')}>
                  <RefreshCw />
                  Verifica motore locale
                </button>
              </>
            ) : (
              <>
                <p className="quiet">
                  {compatible
                    ? 'Inserisci l’endpoint compatibile con /v1. Per servizi remoti usa HTTPS. La chiave viene protetta da Windows; lascia il campo vuoto se il server locale non la richiede.'
                    : free
                    ? 'Avvia l’app di GitHub. Configura i fornitori nel suo pannello, poi inserisci qui la chiave unificata se richiesta. I limiti e i costi dipendono dai fornitori attivati.'
                    : 'Solo chat personale con chiave Hack Club AI. Il servizio ha una quota giornaliera e richiede un account idoneo. Può proporre azioni soggette ai permessi di IRIS.'}
                </p>
                {compatible && (
                  <label>
                    Endpoint OpenAI-compatible
                    <input
                      aria-label="Endpoint API"
                      type="url"
                      maxLength={500}
                      disabled={locked}
                      value={draft.baseUrl || ''}
                      placeholder="http://127.0.0.1:1234/v1"
                      onChange={(e) => field({ baseUrl: e.target.value })}
                    />
                  </label>
                )}
                {free && (
                  <label>
                    Porta di FreeLLMAPI
                    <div className="portentry">
                      <span>127.0.0.1</span>
                      <input
                        aria-label="Porta FreeLLMAPI"
                        type="number"
                        min="1024"
                        max="65535"
                        disabled={locked}
                        value={draft.port}
                        onChange={(e) => {
                          field({ port: e.target.value })
                          setModels([])
                        }}
                      />
                      <span>/v1</span>
                      <button
                        disabled={locked}
                        className="secondary"
                        type="button"
                        onClick={() => field({ port: 31415 })}
                      >
                        Desktop
                      </button>
                      <button
                        disabled={locked}
                        className="secondary"
                        type="button"
                        onClick={() => field({ port: 3001 })}
                      >
                        Server
                      </button>
                    </div>
                  </label>
                )}
                <div>
                  <label>
                    {compatible ? 'Chiave API (facoltativa per server locale)' : free ? 'Chiave unificata' : 'Chiave Hack Club AI'}
                    <div className="row">
                      <input
                        aria-label="Chiave API"
                        type="password"
                        autoComplete="off"
                        disabled={locked}
                        spellCheck={false}
                        maxLength={2048}
                        placeholder={
                          saved
                            ? 'Salvata su Windows · lascia vuoto per mantenerla'
                            : compatible
                              ? 'Facoltativa per server locale'
                              : free
                              ? 'Se richiesta dal gateway'
                              : 'Chiave personale'
                        }
                        value={draft.key}
                        onChange={(e) => {
                          field({ key: e.target.value })
                          setModels([])
                        }}
                      />
                      {saved && (
                        <button
                          type="button"
                          title="Rimuovi chiave"
                          className="icon"
                          disabled={locked}
                          onClick={() =>
                            ask(
                              'Rimuovere da IRIS la chiave di ' +
                                title +
                                '? Se il servizio è attivo, IRIS tornerà al locale.',
                              () => action('forget')
                            )
                          }
                        >
                          <Trash2 />
                        </button>
                      )}
                    </div>
                  </label>
                </div>
                <div className="modelrow row">
                  <label className="grow">
                    Modello
                    <input
                      aria-label="Modello API"
                      value={draft.model || ''}
                      list="online-models"
                      disabled={locked}
                      spellCheck={false}
                      autoComplete="off"
                      onChange={(e) => field({ model: e.target.value })}
                    />
                  </label>
                  <datalist id="online-models">
                    {[...new Set([...automatic, ...models])].map((m) => (
                      <option key={m} value={m} />
                    ))}
                  </datalist>
                  <button disabled={locked} className="secondary" onClick={() => action('catalog')}>
                    <RefreshCw />
                    Carica modelli
                  </button>
                </div>
                {(free || models.length > 0) && (
                  <select
                    aria-label="Modelli disponibili"
                    disabled={locked}
                    value=""
                    onChange={(e) => field({ model: e.target.value })}
                  >
                    <option disabled value="">
                      Scegli dall’elenco
                    </option>
                    {[...new Set([...automatic, ...models])].map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                )}
                <div className="row option">
                  <div className="grow">
                    <b>Risposta locale se l’API non funziona</b>
                    <p>In caso di errore, riprova la domanda sul PC.</p>
                  </div>
                  <Toggle
                    label="Ripiego locale"
                    on={draft.fallback}
                    change={(v) => !locked && field({ fallback: v })}
                  />
                </div>
                <div className="row option">
                  <div className="grow">
                    <b>Usa l’API anche quando parlo</b>
                    <p>Invia al servizio il testo riconosciuto, audio escluso.</p>
                  </div>
                  <Toggle
                    label="Voce online"
                    on={draft.voice}
                    change={(v) => !locked && field({ voice: v })}
                  />
                </div>
                <p className="quiet apidisclosure">
                  <KeyRound />
                  Attivando l’API invii il catalogo strumenti, le domande e fino a 6 messaggi della sessione online. Windows
                  protegge la chiave. La prova invia «Rispondi solo OK» e può consumare quota.
                </p>
              </>
            )}
            {pending && (
              <div className="apiresult">
                <LoaderCircle className="spin" />
                Attendi…
              </div>
            )}
            {note && (
              <div className={'apiresult ' + (note.bad ? 'bad' : '')} role="status">
                {note.message}
              </div>
            )}
            <div className="row provideractions">
              {!local && (
                <button className="secondary" disabled={locked} onClick={() => action('probe')}>
                  Prova API
                </button>
              )}
              <button className="primary grow" disabled={locked} onClick={() => action('save')}>
                {local ? (current ? 'Torna alla chat' : 'Usa il modello locale') : 'Salva e attiva ' + title}
                <ArrowRight />
              </button>
            </div>
          </div>
        </div>
      </div>}
    </section>
  )
}
