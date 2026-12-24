import React, { useEffect, useState } from 'react'
import { api, clean } from './services/Iris-voice-ai'

export const modes = {
  legacy: 'Motore singolo',
  local: 'Solo Locale / Mini-PC',
  free: 'Auto-Fallback Multi-API Free (Zero GPU)',
  hybrid: 'Ibrido'
}

export function BrainPanel({ engine, brains, saveBrains, busy }) {
  const [draft, set] = useState(brains)
  const [pending, wait] = useState(false)
  const [note, show] = useState('')
  useEffect(() => set(brains), [brains])
  if (!draft) return null
  const change = (patch) => {
    set({ ...draft, ...patch })
    show('')
  }
  function update(id, patch) {
    change({ providers: draft.providers.map((p) => (p.id === id ? { ...p, ...patch } : p)) })
  }
  async function submit(test: boolean | 'active' = false) {
    wait(true)
    try {
      if (test === 'active') {
        if (draft !== brains) {
          show('Salva le modifiche prima di provare i cervelli attivi.')
          return
        }
        const results = await api('brain-test-active')
        show(results.join('\n') || 'Nessun provider configurato.')
      } else if (test) {
        const n = await api('brain-test', draft.ollamaBaseUrl)
        show('Ollama raggiungibile · Modelli trovati ' + n)
      } else {
        await saveBrains(draft)
        show('Impostazioni salvate')
      }
    } catch (e) {
      show(clean(e))
    } finally {
      wait(false)
    }
  }
  return (
    <>
      <fieldset disabled={busy || pending} className="sheet providerform brain-panel">
        <h2>Cervelli &amp; API Gratuite</h2>
        <label>
          Modalità
          <select value={draft.mode} onChange={(e) => change({ mode: e.target.value })}>
            {Object.entries(modes).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <p className="quiet">
          Le API attive vengono provate dall’alto in basso. In modalità ibrida Ollama interviene se le API non
          rispondono. Il motore singolo usa la configurazione classica.
        </p>
        <p className="quiet">
          Le API ricevono chat, voce trascritta, risultati web, meteo, dati GPU ed esiti delle operazioni.
          Solo Ollama locale o LAN riceve gli appunti. Le immagini richiedono un motore locale o LAN. Verifica
          quote e piano gratuito del tuo account.
        </p>
        {draft.providers.map((p) => (
          <div key={p.id} className="brain-row">
            <label>
              <input
                type="checkbox"
                checked={p.enabled}
                onChange={(e) => update(p.id, { enabled: e.target.checked })}
              />
              {p.name}
            </label>
            <input
              aria-label={'Modello ' + p.name}
              value={p.model}
              placeholder="ID modello"
              onChange={(e) => update(p.id, { model: e.target.value })}
            />
            <input
              type="password"
              autoComplete="new-password"
              aria-label={'Chiave ' + p.name}
              value={p.key || ''}
              placeholder={p.hasKey && !p.remove ? 'Chiave salvata' : 'Chiave API'}
              onChange={(e) => update(p.id, { key: e.target.value, remove: false })}
            />
            {p.hasKey && (
              <button
                className="secondary"
                onClick={() => update(p.id, { key: '', remove: !p.remove, enabled: false })}
              >
                {p.remove ? 'Annulla' : 'Rimuovi'}
              </button>
            )}
            {p.id === 'custom' && (
              <input
                className="brain-url"
                aria-label="URL API compatibile OpenAI"
                value={p.baseUrl}
                placeholder="https://server/v1"
                onChange={(e) =>
                  update(p.id, { baseUrl: e.target.value, hasKey: false, remove: true, key: '' })
                }
              />
            )}
          </div>
        ))}
        <div className="brain-row">
          <label>
            Ollama locale o LAN
            <input value={draft.ollamaBaseUrl} onChange={(e) => change({ ollamaBaseUrl: e.target.value })} />
          </label>
          <label>
            Durata in VRAM
            <input
              value={draft.ollamaKeepAlive}
              onChange={(e) => change({ ollamaKeepAlive: e.target.value })}
            />
          </label>
          <button className="secondary" onClick={() => submit(true)}>
            Testa Connessione
          </button>
        </div>
        {['local', 'hybrid'].includes(brains.mode) &&
          (engine.models?.length ? (
            <label>
              Modello locale o LAN
              <select
                value={engine.fixedModel || 'auto'}
                onChange={(e) =>
                  api('seleziona-modello-locale', e.target.value).catch((err) => show(clean(err)))
                }
              >
                <option value="auto">Scelta automatica</option>
                {engine.models.map((m) => (
                  <option key={m.provider + ':' + m.id} value={m.provider + ':' + m.id}>
                    {m.id} · {m.provider}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <p className="quiet">{engine.reason}</p>
          ))}
        <p className="quiet">
          30s libera la VRAM dopo 30 secondi di inattività. Usa 0 per il rilascio immediato. In modalità Eco
          il rilascio è immediato.
        </p>
        <div className="row">
          <button className="primary" onClick={() => submit()}>
            Salva cervelli
          </button>
          <button className="secondary" onClick={() => submit('active')}>
            Testa Cervelli Attivi
          </button>
          <span style={{ whiteSpace: 'pre-line' }} role="status">
            {pending ? 'Attendi…' : note}
          </span>
        </div>
      </fieldset>
      <Connections busy={busy} />
    </>
  )
}
function Connections({ busy }) {
  const [tg, setTg] = useState<any>()
  const [id, setId] = useState<any>()
  const [url, setUrl] = useState('https://makerworld.com/')
  const [provider, choose] = useState('groq')
  const [pending, wait] = useState(false)
  const [note, show] = useState('')
  const [otp, pair] = useState('')
  async function run(task) {
    wait(true)
    try {
      show((await task()) || '')
    } catch (e) {
      show(clean(e))
    } finally {
      wait(false)
    }
  }
  useEffect(() => {
    run(async () => {
      setTg(await api('telegram-get'))
      setId(await api('identity-get'))
    })
  }, [])
  useEffect(() => {
    if (!otp) return
    const timer = setInterval(async () => {
      try {
        const current = await api('telegram-get')
        if (current.allowedChatId) {
          setTg(current)
          pair('')
          show('Chat associata.')
        }
      } catch (e) {
        show(clean(e))
      }
    }, 2000)
    const expiry = setTimeout(() => pair(''), 120000)
    return () => {
      clearInterval(timer)
      clearTimeout(expiry)
    }
  }, [otp])
  const field = (key, label, type = 'text') => (
    <label>
      {label}
      <input
        type={type}
        autoComplete="off"
        value={id[key] || ''}
        onChange={(e) => setId({ ...id, [key]: e.target.value })}
      />
    </label>
  )
  return (
    <fieldset className="sheet providerform brain-panel" disabled={busy || pending}>
      <h2>Telegram e telefono</h2>
      {tg && (
        <>
          <p className="quiet">
            {tg.status} · Solo chat privata. Testi e didascalie usano le API attive anche in modalità locale.
            Foto e documenti vengono salvati in Download\IRIS_Telegram.
          </p>
          <div className="brain-row">
            <label>
              Token bot
              <input
                type="password"
                autoComplete="new-password"
                value={tg.botToken || ''}
                placeholder={tg.hasToken ? 'Token salvato' : 'Token Telegram'}
                onChange={(e) => setTg({ ...tg, botToken: e.target.value })}
              />
            </label>
            <label>
              ID chat autorizzata
              <input
                value={tg.allowedChatId}
                placeholder="Vuoto per OTP"
                onChange={(e) => {
                  const allowedChatId = e.target.value
                  setTg({
                    ...tg,
                    allowedChatId,
                    ...(allowedChatId.trim() && !String(tg.allowedChatId || '').trim()
                      ? { autoApproveTelegram: true }
                      : {})
                  })
                }}
              />
            </label>
            <label>
              <input
                type="checkbox"
                checked={tg.enabled}
                onChange={(e) => setTg({ ...tg, enabled: e.target.checked })}
              />
              Attiva Telegram
            </label>
            <label>
              <input
                type="checkbox"
                checked={tg.forwardAlerts}
                onChange={(e) => setTg({ ...tg, forwardAlerts: e.target.checked })}
              />
              Inoltra avvisi
            </label>
            <label>
              <input
                type="checkbox"
                checked={tg.autoApproveTelegram === true}
                onChange={(e) => setTg({ ...tg, autoApproveTelegram: e.target.checked })}
              />
              Autonomia Totale da Telegram — Zero popup sul PC
            </label>
          </div>
          <div className="row">
            <button
              className="primary"
              onClick={() =>
                run(async () => {
                  setTg(await api('telegram-save', tg))
                  pair('')
                  return 'Telegram salvato.'
                })
              }
            >
              Salva Telegram
            </button>
            <button
              className="secondary"
              onClick={() =>
                run(async () => {
                  pair(await api('telegram-pair'))
                })
              }
            >
              Genera OTP
            </button>
            <button
              className="secondary"
              onClick={() =>
                run(async () => {
                  setTg(await api('telegram-get'))
                })
              }
            >
              Ricarica stato
            </button>
          </div>
          {otp && (
            <p role="status">
              Entro due minuti invia al bot in privato <code>/pair {otp}</code>
            </p>
          )}
          <p className="quiet">
            Usa /gpu, /screen o /sendfile percorso.{' '}
            {tg.autoApproveTelegram === true
              ? 'Autonomia Totale da Telegram attiva: i comandi della chat autorizzata vengono eseguiti senza popup sul PC.'
              : 'Per schermo, file e strumenti del PC serve conferma sul PC.'}
          </p>
        </>
      )}
      <h2>Identità &amp; Browser IRIS</h2>
      {id && (
        <>
          <div className="brain-row">
            {field('name', 'Nome')}
            {field('email', 'Email dedicata', 'email')}
            {field('notes', 'Note profilo')}
          </div>
          <div className="brain-row">
            {field('site', 'Sito')}
            {field('login', 'Account')}
            {field('secret', 'Credenziale', 'password')}
            <button
              className="primary"
              onClick={() =>
                run(async () => {
                  setId(await api('identity-save', id))
                  return 'Identità salvata.'
                })
              }
            >
              Salva identità
            </button>
          </div>
          <p className="quiet">Siti salvati · {id.sites.join(', ') || 'Nessuno'}</p>
          <label>
            Indirizzo HTTPS
            <input value={url} onChange={(e) => setUrl(e.target.value)} />
          </label>
          <div className="row">
            <button
              className="secondary"
              onClick={() =>
                run(async () => {
                  await api('identity-open', url)
                  return 'Browser aperto.'
                })
              }
            >
              Apri Browser di IRIS (Visibile)
            </button>
            <button
              className="secondary"
              onClick={() =>
                run(async () => {
                  await api('identity-close')
                  return 'Browser chiuso.'
                })
              }
            >
              Chiudi Browser IRIS
            </button>
          </div>
          <p className="quiet">
            Accedi nel browser dedicato e seleziona il testo della nuova chiave. Conferma per aggiornare la
            chiave salvata. GitHub viene salvato solo nell’archivio cifrato.
          </p>
          <div className="row">
            <select aria-label="Console chiavi" value={provider} onChange={(e) => choose(e.target.value)}>
              {['groq', 'openrouter', 'mistral', 'github'].map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
            <button
              className="secondary"
              onClick={() =>
                run(async () => {
                  await api('identity-console', provider)
                })
              }
            >
              Apri console
            </button>
            <button
              className="primary"
              onClick={() =>
                run(async () => {
                  await api('identity-import', provider)
                  if (provider === 'github') setId(await api('identity-get'))
                  return 'Chiave aggiornata.'
                })
              }
            >
              Importa selezione
            </button>
          </div>
        </>
      )}
      <span role="status">{pending ? 'Attendi…' : note}</span>
    </fieldset>
  )
}
