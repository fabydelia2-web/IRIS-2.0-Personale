# Vulnerabilità e limiti di sicurezza noti

[English](KNOWN-VULNERABILITIES.md)

Questa pagina registra limiti rilevanti per la sicurezza e problemi noti di IRIS 2.0 Personale. Non è una certificazione di sicurezza. **Nessun software è sicuro al 100%**, e IRIS non fa eccezione.

**Data dell’istantanea:** 24 dicembre 2026 · **Linea attuale:** 3.2.0 (installer ufficiale Windows non firmato pubblicato; la v3.1.1 resta di soli sorgenti).

## Advisory confermati e audit dipendenze

Alla preparazione di questa istantanea:

- non risulta alcun advisory di sicurezza pubblico o CVE assegnato o registrato in questo repository per IRIS 2.0 Personale 3.2.0;
- la segnalazione privata di vulnerabilità GitHub è abilitata su https://github.com/fabydelia2-web/IRIS-2.0-Personale/security/advisories/new;
- `npm audit --audit-level=moderate` sull’albero dipendenze bloccato ha riportato **0 vulnerabilità note**;
- la dipendenza Python `pillow==13.0.0` (usata sia nei test sia nel runtime incorporato) ha un advisory aperto senza versione corretta, `GHSA-rr9w-vmjp-9cg9` / `CVE-2026-137940` (media): una divisione o modulo per `-1` tramite `ImageMath` su un TIFF malformato in modalità `I` può causare un’eccezione hardware. IRIS usa solo `Image`, `ImageDraw`, `ImageFont` e `ImageGrab` e non chiama `ImageMath`, quindi quel percorso non è esercitato dal codice attuale; aggiorna il pin quando sarà disponibile una release di Pillow corretta;
- questa assenza di altri rilievi non dimostra che il codice o versioni future delle dipendenze non contengano vulnerabilità.

Advisory confermati, correzioni e versioni interessate saranno pubblicati tramite GitHub Security Advisories, note di rilascio e `CHANGELOG.md`. Le linee precedenti non hanno una finestra di manutenzione garantita.

## Limiti noti rilevanti per la sicurezza

Sono voci di hardening non risolte o limiti di progetto, non necessariamente vulnerabilità sfruttabili da remoto. Sono documentati perché utenti e collaboratori possano decidere consapevolmente.

| Area | Limite attuale | Mitigazione / stato |
| --- | --- | --- |
| Handler IPC legacy | 16 handler di memoria/note in `src/main/logic/iris-memory-save.ts`, `notes-manager.ts` e `permanent-memory.ts` si registrano direttamente con `ipcMain.handle` invece del wrapper di convalida mittente usato in `src/main/index.ts`. | Sandbox del renderer, isolamento del contesto, CSP, lista consentita del preload e restrizioni di finestra/navigazione restano attivi. Hardening e test di regressione sono nel [piano di sviluppo](../ROADMAP.it.md). |
| Autonomia totale | Abilitare l’autonomia totale amplia le azioni automatiche proposte dal modello; i controlli di percorso degli strumenti file sono allentati e alcune restrizioni su percorsi sensibili/di sistema vengono saltate. | La modalità predefinita mantiene le normali approvazioni. Attivala solo con input fidati, backup verificati e intenzione esplicita; disattivala prima di lavorare con contenuti non fidati. |
| Plugin, MCP e auto-sviluppo | I plugin girano in un processo separato con flag Node ristretti, i server MCP sono processi locali figli e l’auto-sviluppo lavora su una copia isolata, ma nessuno è una sandbox del sistema operativo. | Girano con i privilegi dell’utente e possono accedere a ciò che l’utente può accedere. Installa solo estensioni/server fidati, controlla manifest, diff e log e conserva backup. I controlli statici non garantiscono sicurezza di codice arbitrario. |
| Dati del profilo a riposo | `safeStorage` protegge chiavi salvate dei fornitori, configurazione Telegram, dati di identità e fatti permanenti dove previsto, ma la cartella del profilo non è cifrata integralmente. Cronologia chat, note, telemetria, alcuni export e file precedenti possono essere leggibili dall’account Windows. | Proteggi account Windows e cifratura disco, tieni privati i backup, non condividere il profilo e revoca le credenziali presso il fornitore se esposte. Vedi [privacy](PRIVACY.it.md). |
| Contenuti non fidati e prompt injection | Documenti, risultati di ricerca web, OCR/screenshot, output di plugin/MCP e risposte del modello sono input non fidati. Una risposta del modello non dimostra che un’azione sia riuscita. | Mantieni le approvazioni attive, verifica file/finestre di destinazione, evita contenuti ostili in autonomia totale e usa gli strumenti con il minimo accesso necessario. |
| Installer ufficiale non firmato | Per la 3.2.0 non esiste un certificato di firma del codice: `IRIS-Setup.exe` e l’eseguibile dell’app sono pubblicati **non firmati** (`NotSigned`). Windows può mostrare “editore sconosciuto” o SmartScreen. La v3.1.1 resta di soli sorgenti. | Scarica solo dalla pagina Releases canonica, verifica dimensione e SHA-256 con `SHA256SUMS.txt`/`release-manifest.json` e controlla origine e versione; non disattivare Defender/SmartScreen/UAC. Vedi [distribuzioni ufficiali](DISTRIBUTION.it.md) e [firma digitale](CODE-SIGNING.it.md). |
| Automazione delle release | Il workflow `.github/workflows/installer.yml` prepara l’installer per future release con tag (`v*`) e `workflow_dispatch`, con manifest/checksum; per la 3.2.0 build, prove e pubblicazione sono state eseguite localmente dal manutentore sulla copia pubblica. Firma e attestazioni di provenienza non sono implementate. | La CI di verifica deve passare sul commit pubblicato; verificare gli asset riscaricandoli e ricalcolando gli hash. Vedi [build verificabili](BUILD-VERIFICATION.it.md). |
| Componenti opzionali e runtime incorporato | Modelli Ollama, risorse Vosk/Piper, FreeLLMAPI, server MCP e plugin sono esterni o forniti dall’utente e non sono sottoposti ad audit di sicurezza né inclusi nel repository sorgente. L’installer incorpora Python 3.11.9 e wheel di terze parti bloccate in `requirements-runtime.txt`; Vosk/Piper vengono scaricati su richiesta al primo avvio. | Procurateli da fonti originali fidate, controlla licenze e hash e ricorda che hanno comportamento di sicurezza e privacy proprio. L’inventario licenze del runtime è in `Licenze/Python-runtime.txt`. |
| Verifica automazione desktop | Rilevamento finestre e controllo testo dipendono dall’app di destinazione; rilevamento UWP/launcher e ridimensionamento multi-monitor richiedono altre prove fisiche. | Controlla azioni e finestre di destinazione; interrompi la sessione in caso di comportamento inatteso. È un limite di sicurezza operativa, non una garanzia di automazione precisa. |

## Cosa devono fare gli utenti

1. Scarica solo dalla pagina Releases ufficiale descritta in [DISTRIBUTION.it.md](DISTRIBUTION.it.md); non disattivare mai Defender, SmartScreen o UAC per eseguire IRIS.
2. Verifica dimensione e SHA-256 (e la firma quando disponibile) prima di eseguire binari; per la 3.2.0 l’installer è non firmato, quindi confronta sempre l’hash con `SHA256SUMS.txt` e l’origine con la pagina Releases canonica.
3. Tieni privati dati sensibili, chiavi API e profili; usa dati fittizi in test e segnalazioni.
4. Per lavori sensibili lascia disattivati autonomia, strumenti di rete, accesso allo schermo e Telegram; leggi [privacy](PRIVACY.it.md).
5. Usa la linea supportata più recente e leggi le note di rilascio prima di aggiornare.
6. Segnala in privato presunte vulnerabilità come descritto in [SECURITY.it.md](../SECURITY.it.md), senza dettagli pubblici né segreti reali.

## Come vengono aggiornati i problemi

Quando un problema di sicurezza viene confermato, i manutentori cercheranno di documentare versioni interessate, impatto, gravità, mitigazioni e correzioni in un GitHub Security Advisory e nelle note di rilascio, citando chi segnala quando desiderato e appropriato. Tempi di risposta e correzione sono best-effort; non esiste bug bounty né SLA garantito.
