# Sicurezza

[English](SECURITY.md)

Segnala in privato azioni non autorizzate, esposizione di dati, errori dei permessi, build non sicure e download sospetti. La linea attuale è la **3.2.0**. Non è garantita la manutenzione delle linee precedenti.

IRIS non viene dichiarato sicuro al 100%. Nessun software lo è. Usa difese stratificate, verifica i download, conserva backup e limita gli accessi a ciò che serve.

Documenti collegati: [distribuzioni ufficiali e verifica download](docs/DISTRIBUTION.it.md) · [problemi di sicurezza noti](docs/KNOWN-VULNERABILITIES.it.md) · [stato della firma](docs/CODE-SIGNING.it.md) · [build verificabili](docs/BUILD-VERIFICATION.it.md) · [privacy](docs/PRIVACY.it.md).

## Segnalare una vulnerabilità

Apri la [segnalazione privata di vulnerabilità su GitHub](https://github.com/fabydelia2-web/IRIS-2.0-Personale/security/advisories/new) (**Security → Advisories → Report a vulnerability**). Non inserire dettagli su vulnerabilità in issue o PR pubbliche.

Indica revisione, versione Windows, componente, impatto, permessi e riproduzione minima con dati fittizi. Non allegare credenziali, registri integrali o profili. Ferma le integrazioni coinvolte e sostituisci subito le chiavi esposte. Concorda la divulgazione dopo la verifica; riconoscimento/credito solo con consenso. Tempi di risposta e correzione sono best-effort; non sono garantiti bug bounty né SLA.

## Download e release ufficiali

- Sono ufficiali solo le release sulla [pagina GitHub Releases del repository canonico](https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases), con commit/tag e hash del manifest corrispondenti. La [release v3.2.0](https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/tag/v3.2.0) pubblica l’installer ufficiale **non firmato** `IRIS-Setup.exe` con `SHA256SUMS.txt` e `release-manifest.json`; la v3.1.1 resta di soli sorgenti. Verifica sempre origine e SHA-256 prima dell’uso; vedi [guida Windows](docs/INSTALL.it.md).
- Verifica SHA-256, dimensione in byte, versione e, quando disponibile, firma Authenticode prima di eseguire un binario. Vedi [distribuzioni ufficiali](docs/DISTRIBUTION.it.md).
- Non disattivare mai Defender, SmartScreen, UAC o firewall per eseguire IRIS e non inviare mai chiavi API, profili o log a chi offre assistenza in privato.
- Un hash o una firma dimostrano integrità/identità dell’editore, non che il software sia privo di difetti o sicuro per ogni uso.

## Modello di sicurezza e limiti

- Il renderer gira con `contextIsolation`, sandbox e `webSecurity` attivi; il preload espone solo una lista consentita di canali IPC e il processo main convalida il mittente delle chiamate. Alcuni handler legacy di memoria/note in `src/main/logic` si registrano ancora direttamente: sono una voce di hardening aperta descritta nei [problemi di sicurezza noti](docs/KNOWN-VULNERABILITIES.it.md).
- Le azioni degli strumenti sono valutate nel processo main; le operazioni rischiose richiedono autorizzazione dall’archivio del main. Le chiavi dei fornitori e i segreti configurati sono cifrati a riposo con `safeStorage` di Electron dove previsto, ma la cartella del profilo non è cifrata integralmente.
- I plugin girano in un processo separato con restrizioni Node e i server MCP sono processi locali. Non sono una sandbox del sistema operativo: girano con i privilegi dell’utente. Installa solo estensioni e server fidati.
- L’auto-sviluppo lavora su una copia isolata con build, test e backup/ripristino, ma controlli statici e test non garantiscono la sicurezza di codice arbitrario.
- L’autonomia totale amplia le azioni proposte dal modello eseguibili automaticamente e allenta alcune restrizioni di percorso/sensibili; usala solo con input fidati e backup verificati. Il modello normale di approvazione resta il predefinito.
- Documenti, risultati web, contenuti OCR/schermo, output di plugin/MCP e risposte del modello sono input non fidati. Non fidarti dell’affermazione del modello che un’azione sia riuscita: verifica file, finestre e risultati. Consulta [privacy](docs/PRIVACY.it.md) prima di attivare rete, schermo o autonomia.

## Permessi e accessi

IRIS è un’applicazione desktop che gira come utente Windows connesso. L’uso normale non richiede diritti di amministratore e IRIS non aggira UAC. Le sue capacità sono controllate da configurazione e approvazioni nel processo main:

- **File e profilo:** salva dati in `%APPDATA%\IRIS 2.0 Personale`; gli strumenti file operano su posizioni scelte/autorizzate dall’utente (i risultati delle attività possono usare `C:\IRIS\Attivita`). Non cifra silenziosamente l’intero profilo; vedi [privacy](docs/PRIVACY.it.md).
- **Rete:** usa modelli/endpoint locali come Ollama; contatta servizi esterni solo quando abiliti fornitori cloud, meteo, ricerca web, Telegram, plugin/MCP o voce cloud. Non usa servizi remoti di analytics o telemetria e non ha aggiornamento automatico.
- **Microfono, schermo e visione:** le funzioni vocali/microfono richiedono il tuo input e i permessi Windows; visione/OCR dello schermo gira localmente e invia testo al modello configurato secondo le impostazioni del fornitore. Non puntare la cattura schermo su contenuti sensibili.
- **Controllo desktop:** apertura finestre, digitazione, azioni su processi/strumenti e comandi PowerShell possono modificare il computer. Le azioni rischiose richiedono approvazione nel processo main; alcune azioni sono automatiche secondo la policy documentata. Esamina ogni richiesta e non abilitare l’autonomia totale per lavori non fidati.
- **Estensioni e auto-sviluppo:** plugin, server MCP e modifiche di sviluppo generate possono eseguire codice con i privilegi dell’utente. Non sono una sandbox OS; installa solo componenti fidati, controlla manifest/diff/log e conserva backup. IRIS non scarica ed esegue automaticamente codice remoto.
- **Installer e build dai sorgenti:** l’installer 3.2.0 è per utente, non richiede privilegi di amministratore e non è firmato; contiene il runtime Python 3.11.9 incorporato. `npm.cmd ci` e l’installazione di Electron scaricano dipendenze/runtime ed eseguono script di installazione dei pacchetti. Compila in una cartella/profilo puliti dal lockfile revisionato.

## Problemi noti

Advisory confermati e limiti aperti rilevanti per la sicurezza sono registrati nei [problemi di sicurezza noti](docs/KNOWN-VULNERABILITIES.it.md) e riassunti nelle [note di rilascio](docs/RELEASE.it.md). Controlla quella pagina e le note di rilascio prima di attivare funzioni sensibili.
