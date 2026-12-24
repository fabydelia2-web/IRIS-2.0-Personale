# IRIS 2.0 Personale

[English](README.md)

[![Licenza: MIT](https://img.shields.io/badge/licenza-MIT-blue.svg)](LICENSE)
[![Release v3.1.1](https://img.shields.io/badge/release-v3.1.1-blue.svg)](https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/tag/v3.1.1)
[![Verifica Windows](https://github.com/fabydelia2-web/IRIS-2.0-Personale/actions/workflows/windows.yml/badge.svg)](https://github.com/fabydelia2-web/IRIS-2.0-Personale/actions/workflows/windows.yml)

![IRIS 2.0 Personale](assets/social-preview.png)

**Your PC. Your AI. Your Rules.**

Il tuo PC. La tua IA. Le tue regole.

IRIS è un assistente IA personale per Windows con memoria persistente, interazione vocale locale, diversi fornitori di IA e strumenti in grado di agire sul computer. L’interfaccia desktop è in italiano. La versione attuale dei sorgenti è **3.1.1**.

**Release pubblica dei sorgenti.** Repository ufficiale: [github.com/fabydelia2-web/IRIS-2.0-Personale](https://github.com/fabydelia2-web/IRIS-2.0-Personale) · Release: [v3.1.1](https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/tag/v3.1.1). La versione 3.1.1 è pubblicata come **release di soli sorgenti** con archivio sorgenti, `release-manifest.json` e `SHA256SUMS.txt`. Non sono disponibili SETUP.exe, installer, binari firmati o download eseguibili approvati ufficiali: compila dai sorgenti con la [guida Windows](docs/INSTALL.it.md). Sono ufficiali solo i file elencati nella pagina Releases del repository canonico con manifest corrispondente; fork e copie sono indipendenti salvo dichiarazione esplicita. Vedi [distribuzioni ufficiali e verifica download](docs/DISTRIBUTION.it.md). Il repository non include pesi di modelli IA. IRIS è distribuito con [licenza MIT](LICENSE), conservando l’avviso originale di [IRIS AI](LICENSE-IRIS.txt) in [NOTICE.txt](NOTICE.txt). IRIS non viene dichiarato sicuro al 100%; consulta la [politica di sicurezza](SECURITY.it.md) e i [problemi di sicurezza noti](docs/KNOWN-VULNERABILITIES.it.md).

## Cosa fa IRIS

- **Assistente e memoria:** modelli Ollama locali o fornitori cloud compatibili OpenAI e Gemini, fatti persistenti con storico delle versioni, filo conversazionale condiviso e conoscenza operativa locale (`system_knowledge`).
- **Voce:** riconoscimento vocale Vosk, voci neurali Piper e sintesi Windows SAPI di riserva, con controlli di microfono e uscita in **Impostazioni**.
- **Strumenti e permessi:** ricerca e lettura file, meteo, ricerca web, note, agenda, promemoria, lettura documenti (PDF/DOCX), plugin in processo separato e server MCP su stdio. Le azioni rischiose passano dall’archivio delle autorizzazioni nel processo main.
- **Desktop e agenti:** apertura finestre e controllo digitazione verificati, visione con OCR locale, 17 ruoli agente, delega automatica per lavori in background, coda attività e annullamento.
- **Sviluppo e sicurezza:** proposte di auto-sviluppo isolate su copia, backup e ripristino, diagnostica locale per richiesta, 243 test Node e script E2E Playwright nel codice sorgente.

## Una prima prova

1. Segui la [guida Windows dai sorgenti](docs/INSTALL.it.md). La release 3.1.1 è di soli sorgenti: non sono forniti installer o binari firmati.
2. Apri **Motori e API** e seleziona un modello locale già presente. Per la prima sessione lascia disattivate le azioni autonome e Telegram.
3. In **Assistente** prova a chiedere «Suggerisci tre titoli per un diario di viaggio». Salvane uno in **Note**. Apri **Memoria** per controllare i dettagli ricordati.

Puoi anche organizzare attività in **Agenda**, provare la voce con risorse compatibili o chiedere a IRIS di interagire con i file. Prima controlla destinazione e permessi: alcune azioni possono partire automaticamente. La [guida alla privacy](docs/PRIVACY.it.md) spiega quali dati possono uscire dal PC.

## Come nasce questa edizione

Una persona voleva costruire un assistente personale ambizioso. Il punto di partenza è stato [IRIS AI v1.2.3](https://github.com/FlowShift-in/IRIS-AI/tree/v1.2.3), citato in [NOTICE.txt](NOTICE.txt). Con strumenti di IA come supporto a programmazione, sviluppo e analisi, l’autore ha sperimentato idee, imparato dagli errori e migliorato questa edizione un passo alla volta.

Dietro IRIS non c’è un’azienda né un team: passione, curiosità e determinazione hanno sostenuto il progetto. Lo sviluppo è aperto a persone di tutto il mondo: non serve un permesso per studiare, creare fork, sperimentare, riscrivere o condividere la propria versione con la licenza MIT. I riscontri e i contributi in italiano e inglese sono benvenuti e partecipare è gratuito.

## Dove trovare aiuto

- [Discussioni](https://github.com/fabydelia2-web/IRIS-2.0-Personale/discussions) · [Segnalazioni](https://github.com/fabydelia2-web/IRIS-2.0-Personale/issues) · [Primi contributi](https://github.com/fabydelia2-web/IRIS-2.0-Personale/labels/good%20first%20issue) · [Come contribuire](CONTRIBUTING.it.md)
- [Domande frequenti](docs/FAQ.it.md) · [Assistenza](SUPPORT.it.md) · [Segnalazioni riservate](SECURITY.it.md) · [Problemi di sicurezza noti](docs/KNOWN-VULNERABILITIES.it.md)
- [Distribuzioni ufficiali e verifica download](docs/DISTRIBUTION.it.md) · [Build verificabili](docs/BUILD-VERIFICATION.it.md) · [Firma digitale Windows](docs/CODE-SIGNING.it.md)
- [Architettura e test](docs/DEVELOPMENT.it.md) · [Contribuire](CONTRIBUTING.it.md) · [Codice di condotta](CODE_OF_CONDUCT.it.md)
- [Obiettivi](ROADMAP.it.md) · [Novità](CHANGELOG.md) · [Note di rilascio](docs/RELEASE.it.md) · [Licenze](docs/LICENSES.it.md) · [Procedura di pubblicazione](docs/PUBLISH.it.md) · [Kit di promozione](docs/PROMOTION.it.md)
