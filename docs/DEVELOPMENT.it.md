# Architettura e verifiche

[English](DEVELOPMENT.md)

## Dal messaggio all’azione

L’interfaccia React in `src/renderer/src/main.tsx` usa la lista consentita di `src/preload.cjs`. Il processo principale Electron (`src/main/index.ts`) convalida il mittente IPC, seleziona il contesto e chiama `model.ts`. Consulta `brain-router.ts` per scelta e sostituzione dei fornitori. Tieni segreti e stato delle approvazioni fuori dal renderer.

Segui le richieste in `tools.ts`, `permissions.ts` e `pc-tools.ts`. Copri richieste negate e consentite. Consulta `living-memory.ts` per gli scambi precedenti, `operational-knowledge.ts` per il contesto operativo, `telemetry.ts` per i tempi locali e `memory-store.ts` per i fatti versionati. Una risposta del modello non dimostra l’esito di un’azione: gli strumenti desktop restituiscono evidenze verificate oppure un errore.

Confini principali:

- `src/preload.cjs` espone solo invocazioni esplicite; ogni nuovo canale va registrato nel main, aggiunto alla lista consentita del preload, usato dall’helper del renderer e coperto da test.
- Isolamento del renderer, sandbox, `webSecurity`, CSP e blocco della navigazione non vanno indeboliti.
- Le autorizzazioni degli strumenti vivono nel processo main (`ApprovalStore` in `permissions.ts`). I plugin girano in un processo separato e i server MCP sono processi locali, ma nessuno dei due è una sandbox del sistema operativo.
- Le proposte di auto-sviluppo lavorano su una copia isolata con build, test e backup/ripristino; i controlli statici non garantiscono sicurezza di codice arbitrario.

Vedi la [politica di sicurezza](../SECURITY.it.md) per limiti noti e segnalazioni private.

## Controlli su un profilo Windows temporaneo

Segui la [guida](INSTALL.it.md) fino all’installazione di Electron. Mantieni attiva `IRIS_ISOLATED_BUILD=1`. Installa le dipendenze Python dei test con `python -m pip install -r requirements-ci.txt` e il browser con `python -m playwright install chromium`, poi esegui `npm.cmd run build` e `npm.cmd test`. Richiedi uscita zero e verifica conteggi e test saltati. L’istantanea 3.1.1 verificata ha superato **243/243** test Node. Usa dati sintetici ed evita script live o benchmark UI sui profili personali.

Per le prove E2E manuali usa Python 3.11 con Playwright, sessione grafica, risorse vocali compatibili e motore di prova configurato. L’istantanea verificata ha superato:

- `python scripts/check.py --voice --italiano` (flussi desktop con dispositivi audio simulati, modello locale, visione, Piper, plugin, MCP, agenti);
- `python scripts/check.py --extra` (fotocamera e voce simulate e percorsi aggiuntivi dei fornitori);
- `python scripts/check_docs.py` (fixture PDF/DOCX del worker);
- `node scripts/check_conversation.cjs` (generazione Piper e fallback SAPI; ascolto percettivo non eseguito).

Altri script disponibili: `python scripts/check.py --ricerca`, `--packed --fast --voice --italiano` dopo `node scripts/pack.cjs`, e le verifiche live `node scripts/check_live.cjs`. `--api` richiede una fixture locale di FreeLLMAPI (`gateway/`) non distribuita in questo repository. `--live` usa la webcam reale e va eseguito solo con consenso. Gli script live richiedono Ollama, modelli, rete o GPU e non fanno parte della suite offline. In assenza di risorse indica copertura bloccata, non riuscita.

Le modifiche alla sola documentazione possono essere controllate con `python .github/check.py` dopo `git add`; verifica inventario dipendenze, link bilingui, percorsi bloccati e schemi di segreti sugli oggetti Git. È una barriera di controllo, non un audit di sicurezza completo. Per provenienza delle release, limiti di riproducibilità e verifica dei file finali vedi [build verificabili](BUILD-VERIFICATION.it.md); per i controlli dei download ufficiali vedi [distribuzioni ufficiali](DISTRIBUTION.it.md).
