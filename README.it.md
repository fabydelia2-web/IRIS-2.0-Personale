# IRIS 2.0 Personale

[English](README.md)

[![Licenza: MIT](https://img.shields.io/badge/licenza-MIT-blue.svg)](LICENSE)
[![Release v3.2.0](https://img.shields.io/badge/release-v3.2.0-blue.svg)](https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/tag/v3.2.0)
[![Verifica Windows](https://github.com/fabydelia2-web/IRIS-2.0-Personale/actions/workflows/windows.yml/badge.svg)](https://github.com/fabydelia2-web/IRIS-2.0-Personale/actions/workflows/windows.yml)

![IRIS 2.0 Personale](assets/social-preview.png)

**Your PC. Your AI. Your Rules.**

Il tuo PC. La tua IA. Le tue regole.

IRIS è un assistente IA personale per Windows con memoria persistente, interazione vocale locale, diversi fornitori di IA e strumenti in grado di agire sul computer. L’interfaccia desktop è in italiano. La versione attuale è **3.2.0**.

## Scarica e installa IRIS

**[Scarica IRIS-Setup.exe (Windows 10/11 x64)](https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/download/v3.2.0/IRIS-Setup.exe)** · [Pagina release v3.2.0](https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/tag/v3.2.0) · [Checksum SHA-256](https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/download/v3.2.0/SHA256SUMS.txt)

Non servono Node.js, Python, Git o il terminale: l’installer include l’app e il runtime Python necessario al funzionamento. Fai doppio clic su `IRIS-Setup.exe`, scegli la lingua (italiano o inglese), la cartella di installazione e, se vuoi, il collegamento sul desktop. Alla fine puoi avviare IRIS subito. L’installer crea i collegamenti nel menu Start e un disinstallatore; aggiornamenti e disinstallazione non eliminano memoria, configurazione e dati personali in `%APPDATA%\IRIS 2.0 Personale`.

**L’installer non è firmato digitalmente** (nessun certificato di firma del codice è stato acquistato): Windows può mostrare “editore sconosciuto” o un avviso SmartScreen. Non disattivare Defender, SmartScreen o UAC; verifica origine, dimensione e SHA-256 con [distribuzioni ufficiali e verifica download](docs/DISTRIBUTION.it.md) e [firma digitale](docs/CODE-SIGNING.it.md).

Al primo avvio una guida bilingue controlla l’hardware e permette di scegliere la lingua, scaricare i modelli vocali Vosk e la voce Piper Paola solo se desiderati, e configurare un modello locale. I pesi dei modelli non sono inclusi nel setup per non gonfiarlo: servono rete e download su richiesta. Ollama non è incorporato; se è già installato, la guida può scaricare un modello gratuito Qwen2.5. Sono ufficiali solo i file elencati nella pagina Releases del repository canonico con checksum corrispondente; fork e copie sono indipendenti salvo dichiarazione esplicita. Per compilare dai sorgenti vedi la [guida Windows](docs/INSTALL.it.md). IRIS è distribuito con [licenza MIT](LICENSE), conservando l’avviso originale di [IRIS AI](LICENSE-IRIS.txt) in [NOTICE.txt](NOTICE.txt). IRIS non viene dichiarato sicuro al 100%; consulta la [politica di sicurezza](SECURITY.it.md) e i [problemi di sicurezza noti](docs/KNOWN-VULNERABILITIES.it.md).

## Cosa fa IRIS

- **Assistente e memoria:** modelli Ollama locali o fornitori cloud compatibili OpenAI e Gemini, fatti persistenti con storico delle versioni, filo conversazionale condiviso e conoscenza operativa locale (`system_knowledge`).
- **Voce:** riconoscimento vocale Vosk, voci neurali Piper e sintesi Windows SAPI di riserva, con controlli di microfono e uscita in **Impostazioni**.
- **Strumenti e permessi:** ricerca e lettura file, meteo, ricerca web, note, agenda, promemoria, lettura documenti (PDF/DOCX), plugin in processo separato e server MCP su stdio. Le azioni rischiose passano dall’archivio delle autorizzazioni nel processo main.
- **Desktop e agenti:** apertura finestre e controllo digitazione verificati, visione con OCR locale, 17 ruoli agente, delega automatica per lavori in background, coda attività e annullamento.
- **Sviluppo e sicurezza:** proposte di auto-sviluppo isolate su copia, backup e ripristino, diagnostica locale per richiesta, 243 test Node e script E2E Playwright nel codice sorgente.
- **Installazione guidata:** installer Windows 10/11 x64 bilingue italiano/inglese, runtime Python 3.11.9 incorporato, disinstallatore, aggiornamenti che conservano il profilo e procedura di primo avvio per modelli e voce.

## Una prima prova

1. Scarica [IRIS-Setup.exe](https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/download/v3.2.0/IRIS-Setup.exe), installalo e completa la guida al primo avvio (oppure compila dai [sorgenti](docs/INSTALL.it.md)).
2. Se durante la guida hai configurato Ollama o un fornitore cloud, apri **Motori e API** e verifica il modello selezionato. Per la prima sessione lascia disattivate le azioni autonome e Telegram.
3. In **Assistente** prova a chiedere «Suggerisci tre titoli per un diario di viaggio». Salvane uno in **Note**. Apri **Memoria** per controllare i dettagli ricordati.

Puoi anche organizzare attività in **Agenda**, provare la voce con risorse compatibili o chiedere a IRIS di interagire con i file. Prima controlla destinazione e permessi: alcune azioni possono partire automaticamente. La [guida alla privacy](docs/PRIVACY.it.md) spiega quali dati possono uscire dal PC.

## Come nasce questa edizione

Una persona voleva costruire un assistente personale ambizioso. Il punto di partenza è stato [IRIS AI v1.2.3](https://github.com/FlowShift-in/IRIS-AI/tree/v1.2.3), citato in [NOTICE.txt](NOTICE.txt). Con strumenti di IA come supporto a programmazione, sviluppo e analisi, l’autore ha sperimentato idee, imparato dagli errori e migliorato questa edizione un passo alla volta.

Dietro IRIS non c’è un’azienda né un team: passione, curiosità e determinazione hanno sostenuto il progetto. Lo sviluppo è aperto a persone di tutto il mondo: non serve un permesso per studiare, creare fork, sperimentare, riscrivere o condividere la propria versione con la licenza MIT. I riscontri e i contributi in italiano e inglese sono benvenuti e partecipare è gratuito.

## Dove trovare aiuto

- [Discussioni](https://github.com/fabydelia2-web/IRIS-2.0-Personale/discussions) · [Segnalazioni](https://github.com/fabydelia2-web/IRIS-2.0-Personale/issues) · [Primi contributi](https://github.com/fabydelia2-web/IRIS-2.0-Personale/labels/good%20first%20issue) · [Come contribuire](CONTRIBUTING.it.md)
- [Domande frequenti](docs/FAQ.it.md) · [Assistenza](SUPPORT.it.md) · [Segnalazioni riservate](SECURITY.it.md) · [Problemi di sicurezza noti](docs/KNOWN-VULNERABILITIES.it.md)
- [Distribuzioni ufficiali e verifica download](docs/DISTRIBUTION.it.md) · [Build verificabili](docs/BUILD-VERIFICATION.it.md) · [Firma digitale Windows](docs/CODE-SIGNING.it.md) · [Note di rilascio](docs/RELEASE.it.md)
- [Architettura e test](docs/DEVELOPMENT.it.md) · [Contribuire](CONTRIBUTING.it.md) · [Codice di condotta](CODE_OF_CONDUCT.it.md)
- [Obiettivi](ROADMAP.it.md) · [Novità](CHANGELOG.md) · [Note di rilascio](docs/RELEASE.it.md) · [Licenze](docs/LICENSES.it.md) · [Procedura di pubblicazione](docs/PUBLISH.it.md) · [Kit di promozione](docs/PROMOTION.it.md)
