# IRIS 2.0 Personale 3.1.1 · Note della prima release internazionale

[English](RELEASE.md)

**Your PC. Your AI. Your Rules.**

**Stato: preparata, non ancora pubblicata.** È una release dei sorgenti. Per la 3.1.1 non esistono SETUP.exe, installer, binari firmati o allegati di download approvati. Eseguibili e ZIP locali precedenti non sono allegati di release e non corrispondono ai sorgenti attuali.

## Cosa contiene la 3.1.1

- Assistente desktop personale per Windows con interfaccia italiana: chat, fatti persistenti con storico versioni, filo condiviso PC/HUD/Telegram, note, agenda e promemoria.
- Routing di modelli locali e cloud: Ollama/Qwen locali, fornitori compatibili OpenAI, Gemini REST, fallback Groq e selezione del cervello con errori espliciti per blocchi incompatibili.
- Voce: riconoscimento Vosk, sintesi neurale Piper con controllo del catalogo, fallback Windows SAPI e controlli microfono/uscita.
- Strumenti con permessi e codici di autorizzazione nel main: ricerca/lettura/scrittura file entro radici consentite, apertura finestre e digitazione verificate, meteo, ricerca web, lettura documenti (PDF/DOCX), visione/OCR locale dello schermo.
- 17 ruoli agente con ciclo strumenti, delega automatica per lavori multi-passo/in background, pausa su approvazione, coda attività e annullamento.
- Estensioni: plugin in processo separato con permessi da manifest e server MCP stdio con ambiente ridotto; proposte di auto-sviluppo su copia isolata con diff, build/test e backup/ripristino.
- Diagnostica locale: conoscenza operativa persistente (`system_knowledge`), telemetria dei tempi per richiesta salvata nel profilo, documentazione bilingue, modelli issue/PR e CI Windows.

## Requisiti

- Windows x64 con PowerShell.
- Node.js/npm per compilare dai sorgenti (riferimento verificato 26.2.0), rete per dipendenze e runtime Electron.
- Un modello locale o cloud compatibile. Il repository non include pesi di modelli.
- Facoltativi: Ollama, microfono, modelli Vosk, runtime/voci Piper, Python 3.11 + Playwright per E2E e alcuni controlli documenti.

## Installazione

Segui la [guida Windows dai sorgenti](INSTALL.it.md). Compila in una cartella nuova con `IRIS_ISOLATED_BUILD=1`, `npm.cmd ci`, `node node_modules/electron/install.js` e `npm.cmd start`. Non è fornito alcun installer; non trattare un EXE locale non verificato come allegato di release.

## Verifiche eseguite su questa istantanea

- Suite Node: **243/243 superati**, 0 falliti, 0 saltati (~9,5 s).
- E2E voce italiano `python scripts/check.py --voice --italiano`: **ALL PASSED** (audio simulato, modello locale, visione, UI Piper, plugin, MCP, agenti).
- E2E aggiuntivo `python scripts/check.py --extra`: uscita 0.
- Worker documenti `python scripts/check_docs.py`: superato; verifica conversazione `node scripts/check_conversation.cjs`: superata (generazione WAV e fallback SAPI; nessun ascolto umano).
- Build: uscita 0; audit dipendenze: 0 vulnerabilità note nel lockfile verificato.
- Non eseguiti per questa release: E2E pacchettizzato su macchina pulita, installer firmato, `--live` con webcam reale, credenziali cloud/Telegram reali, ascolto percettivo umano della voce. Eseguire la CI Windows sul commit pubblicato.

## Limiti noti

- Interfaccia italiana; al momento il progetto è mantenuto da una persona, con lo sviluppo aperto ai contributi della community; nessun installer, aggiornamento automatico o certificato di firma del codice. Pacchetti locali esistenti non sono firmati e sono obsoleti.
- Risorse opzionali voce/OCR/modello non incluse; se mancano, le funzioni falliscono con errori espliciti.
- Verifica desktop parziale: rilevamento finestre e controllo testo dipendono dall’app (Blocco note è verificato); rilevamento UWP/launcher e ridimensionamento multi-monitor richiedono altre prove fisiche.
- Plugin, server MCP e auto-sviluppo non sono sandbox del sistema operativo; usa componenti fidati e controlla diff/log.
- L’autonomia totale amplia le azioni automatiche proposte dal modello. In quella modalità i controlli di percorso degli strumenti file sono allentati e alcune restrizioni su percorsi sensibili/di sistema vengono saltate; attivala solo con input fidati e backup. Il modello di permessi normale resta il predefinito.
- Alcuni handler IPC legacy di memoria/note in `src/main/logic` si registrano direttamente invece che tramite il wrapper del main che convalida il mittente. Sandbox del renderer, lista consentita del preload e controlli della finestra principale restano attivi; l’hardening è nella [roadmap](../ROADMAP.it.md).
- La cartella del profilo non è cifrata integralmente: `safeStorage` protegge chiavi/config/fatti permanenti dove previsto, mentre cronologia chat, note, telemetria ed export manuali possono essere leggibili. Consulta [privacy](PRIVACY.it.md).
- Fornitori cloud, flussi Telegram reali e benchmark GPU/risorse richiedono credenziali/hardware esterni e in questa istantanea sono coperti solo da test simulati/integrati.

## Privacy

IRIS non usa servizi remoti di analytics/telemetria. I dati restano in `%APPDATA%\IRIS 2.0 Personale` salvo attivazione di fornitore cloud, strumenti web, Telegram, plugin o destinazione MCP. Leggi [dove finiscono i dati](PRIVACY.it.md) prima di attivare rete o autonomia.

## Crediti e licenze

Sviluppato da una persona con strumenti IA a partire dalla base pubblica [IRIS AI v1.2.3](https://github.com/FlowShift-in/IRIS-AI/tree/v1.2.3). Licenza MIT ([LICENSE](../LICENSE)); avviso originale in [LICENSE-IRIS.txt](../LICENSE-IRIS.txt); avvisi di terzi in [NOTICE.txt](../NOTICE.txt), [licenze](LICENSES.it.md) e [registro](../CHANGELOG.md).
