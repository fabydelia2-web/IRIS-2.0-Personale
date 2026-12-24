# IRIS 2.0 Personale 3.2.0 · Note di rilascio

[English](RELEASE.md)

**Your PC. Your AI. Your Rules.**

**Stato: release 3.2.0 con installer ufficiale non firmato.** Repository ufficiale: [github.com/fabydelia2-web/IRIS-2.0-Personale](https://github.com/fabydelia2-web/IRIS-2.0-Personale) · Release: [v3.2.0](https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/tag/v3.2.0) · Download diretto: [IRIS-Setup.exe](https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/download/v3.2.0/IRIS-Setup.exe).

La 3.2.0 introduce un installer Windows 10/11 x64 che installa IRIS e le dipendenze necessarie senza richiedere Node.js, Python, Git o terminale. La release precedente [v3.1.1](https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/tag/v3.1.1) resta invariata come release di soli sorgenti. Vedi [distribuzioni ufficiali e verifica download](DISTRIBUTION.it.md), [installazione](INSTALL.it.md), [build verificabili](BUILD-VERIFICATION.it.md), [firma digitale Windows](CODE-SIGNING.it.md) e [problemi di sicurezza noti](KNOWN-VULNERABILITIES.it.md).

## Novità della 3.2.0

- **Installer ufficiale `IRIS-Setup.exe`**: setup Inno Setup 6.7.4 per Windows 10/11 x64, per utente e senza diritti di amministratore, con scelta della cartella di installazione, collegamenti desktop e menu Start, avvio al termine e disinstallatore.
- **Bilingue italiano/inglese**: l’installer permette di scegliere italiano o inglese. L’interfaccia dell’app resta in italiano.
- **Runtime Python incorporato**: Python 3.11.9 con dipendenze bloccate in `requirements-runtime.txt` (voce Piper, OCR/visione, automazione e utilità Windows) in `resources/python`, con inventario licenze in `Licenze/Python-runtime.txt`.
- **Primo avvio guidato**: rilevamento CPU/core/RAM/GPU, scelta lingua, download su richiesta dei modelli Vosk italiano/inglese (Apache-2.0, verifica dimensione e SHA-256) e della voce Piper Paola; configurazione del modello locale.
- **Ollama non incorporato**: la guida rileva un’installazione esistente di Ollama, offre il link ufficiale di download e può scaricare modelli gratuiti Qwen2.5 (`qwen2.5:1.5b`, `3b`, `7b`) tramite l’API locale, mostrando l’avanzamento e selezionando il modello al termine. Nessun modello a pagamento o con licenza incompatibile viene scaricato.
- **Aggiornamenti e dati**: la reinstallazione sopra la versione precedente sostituisce solo i file dell’app e conserva `%APPDATA%\IRIS 2.0 Personale` (memoria, note, configurazione, chiavi protette, preferenze) e i modelli scaricati. Il disinstallatore rimuove app, collegamenti e registro ma non elimina il profilo.
- **Release automatica**: il workflow GitHub Actions `.github/workflows/installer.yml` genera e pubblica l’installer per future release con tag, con checksum e manifest; il workflow di verifica `windows.yml` resta attivo.

## Cosa contiene l’app

- Assistente desktop personale per Windows con interfaccia italiana: chat, fatti persistenti con storico versioni, filo condiviso PC/HUD/Telegram, note, agenda e promemoria.
- Routing di modelli locali e cloud: Ollama/Qwen locali, fornitori compatibili OpenAI, Gemini REST, fallback Groq e selezione del cervello con errori espliciti per blocchi incompatibili.
- Voce: riconoscimento Vosk, sintesi neurale Piper con controllo del catalogo, fallback Windows SAPI e controlli microfono/uscita.
- Strumenti con permessi e codici di autorizzazione nel main: ricerca/lettura/scrittura file entro radici consentite, apertura finestre e digitazione verificate, meteo, ricerca web, lettura documenti (PDF/DOCX), visione/OCR locale dello schermo.
- 17 ruoli agente con ciclo strumenti, delega automatica per lavori multi-passo/in background, pausa su approvazione, coda attività e annullamento.
- Estensioni: plugin in processo separato con permessi da manifest e server MCP stdio con ambiente ridotto; proposte di auto-sviluppo su copia isolata con diff, build/test e backup/ripristino.
- Diagnostica locale: conoscenza operativa persistente (`system_knowledge`), telemetria dei tempi per richiesta salvata nel profilo, documentazione bilingue, modelli issue/PR e CI Windows.

## Requisiti e installazione

- Windows 10/11 x64. Per l’installer non servono Node.js, Python, Git o terminale.
- Per il primo avvio e i download opzionali serve Internet. Un modello IA locale (Ollama) o un fornitore cloud compatibile è necessario per usare l’assistente; i pesi non sono inclusi nel setup.
- Scarica [IRIS-Setup.exe](https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/download/v3.2.0/IRIS-Setup.exe), verifica SHA-256 con `SHA256SUMS.txt` e segui la [guida](INSTALL.it.md). La build dai sorgenti resta possibile.

## Verifiche eseguite su questa istantanea

Le prove seguenti sono state eseguite sulla copia pubblica del repository e su questa macchina Windows x64, con profili di test dedicati:

- **Build e suite Node:** build completata; `npm test` **243/243 superati**, 0 falliti, 0 saltati.
- **Audit e controllo albero:** `npm audit --audit-level=moderate` **0 vulnerabilità note**; `python .github/check.py` superato.
- **Runtime Python incorporato:** costruito e verificato con import delle librerie e bridge; il pacchetto include `resources/python`.
- **Compilazione installer:** `IRIS-Setup.exe` generato con Inno Setup 6.7.4; versione file dell’app verificata `3.2.0.0`; metadati installer coerenti con 3.2.0.
- **Installazione:** installazione silenziosa in un percorso personalizzato con spazi; verificati file, collegamenti desktop e menu Start, voce di registro di disinstallazione.
- **Primo avvio:** procedura guidata verificata sull’app installata con profilo temporaneo; cambio lingua IT/EN, download reale del modello Vosk italiano con verifica integrità, download reale della voce Piper Paola tramite il runtime Python incorporato (segnalato come `Python locale`), salvataggio dello stato di completamento.
- **Ollama:** rilevamento dell’installazione locale, download reale del modello gratuito `qwen2.5:1.5b` tramite l’API locale, avanzamento e selezione automatica del modello; rifiuto di modelli non in catalogo. Gli eventi di avanzamento sono stati confermati con un log temporaneo di prova, non incluso nel pacchetto.
- **Aggiornamento:** reinstallazione sopra la versione installata; file dell’app ripristinati e dati di profilo (note, impostazioni, memoria utente, stato primo avvio) conservati; la procedura guidata non è ricomparsa.
- **Disinstallazione:** disinstallazione silenziosa riuscita; cartella di installazione, collegamenti creati e voce di registro rimossi; profilo dati e dati di test conservati.
- **Firma:** `Get-AuthenticodeSignature` su `IRIS-Setup.exe` e sull’eseguibile app restituisce `NotSigned`.
- **Firma/installer pulito:** non è stato possibile acquistare un certificato di firma né attivare servizi a pagamento; l’installer è pubblicato esplicitamente come **non firmato**.

### Non eseguito o non verificato

- Prova su macchina virtuale o installazione Windows pulita: **non eseguita**; le prove sono state fatte su questa macchina Windows con percorso e profilo di test dedicati.
- Click interattivo sull’installer grafico e sulla casella “Avvia IRIS” finale: l’installazione è stata provata in modalità silenziosa e l’app è stata avviata e pilotata tramite Playwright; il flusso grafico completo non è stato cliccato manualmente.
- Riproducibilità byte per byte dell’installer e firma Authenticode: non garantite/non presenti.
- E2E completo su macchina pulita con microfono/webcam reali, credenziali cloud/Telegram reali, ascolto percettivo umano: non eseguiti.

## Limiti noti

- Interfaccia dell’app in italiano; installer e guida al primo avvio sono bilingui italiano/inglese. Manutentore singolo; contributi della community benvenuti.
- **Installer non firmato**: Windows può mostrare “editore sconosciuto” o SmartScreen. Non disattivare Defender, SmartScreen o UAC; verifica sempre SHA-256 e origine.
- Nessun aggiornamento automatico in background: gli aggiornamenti si installano eseguendo il nuovo setup sopra la versione esistente e conservano i dati.
- I pesi dei modelli IA, i modelli Vosk e le voci Piper non sono inclusi nel setup: il primo avvio richiede rete per scaricarli. Ollama e i fornitori cloud restano esterni.
- Verifica desktop parziale: rilevamento finestre e controllo testo dipendono dall’app (Blocco note è verificato); rilevamento UWP/launcher e ridimensionamento multi-monitor richiedono altre prove fisiche.
- Plugin, server MCP e auto-sviluppo non sono sandbox del sistema operativo; usa componenti fidati e controlla diff/log.
- L’autonomia totale amplia le azioni automatiche proposte dal modello; in quella modalità i controlli di percorso degli strumenti file sono allentati e alcune restrizioni su percorsi sensibili/di sistema vengono saltate. Attivala solo con input fidati e backup.
- Alcuni handler IPC legacy di memoria/note in `src/main/logic` si registrano direttamente invece che tramite il wrapper del main che convalida il mittente. Sandbox del renderer, lista consentita del preload e controlli della finestra principale restano attivi; l’hardening è nella [roadmap](../ROADMAP.it.md).
- La cartella del profilo non è cifrata integralmente: `safeStorage` protegge chiavi/config/fatti permanenti dove previsto, mentre cronologia chat, note, telemetria ed export manuali possono essere leggibili. Consulta [privacy](PRIVACY.it.md).
- La dipendenza Python `pillow==13.0.0` ha un advisory medio aperto senza versione corretta (`GHSA-rr9w-vmjp-9cg9` / `CVE-2026-137940`); IRIS non usa `ImageMath`. Dettagli in [problemi di sicurezza noti](KNOWN-VULNERABILITIES.it.md).

## Privacy

IRIS non usa servizi remoti di analytics/telemetria. I dati restano in `%APPDATA%\IRIS 2.0 Personale` salvo attivazione di fornitore cloud, strumenti web, Telegram, plugin o destinazione MCP. I download del primo avvio contattano i server dei modelli (Vosk, Hugging Face/Piper, Ollama) solo su richiesta dell’utente. Leggi [dove finiscono i dati](PRIVACY.it.md) prima di attivare rete o autonomia.

## Crediti e licenze

Sviluppato da una persona con strumenti IA a partire dalla base pubblica [IRIS AI v1.2.3](https://github.com/FlowShift-in/IRIS-AI/tree/v1.2.3). Licenza MIT ([LICENSE](../LICENSE)); avviso originale in [LICENSE-IRIS.txt](../LICENSE-IRIS.txt); avvisi di terzi in [NOTICE.txt](../NOTICE.txt), [licenze](LICENSES.it.md) e [registro](../CHANGELOG.md).
