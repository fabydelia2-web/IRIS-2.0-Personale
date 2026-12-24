# Sicurezza

[English](SECURITY.md)

Segnala in privato azioni non autorizzate, esposizione di dati, errori dei permessi e release insicure. La linea in sviluppo è la 3.1.1. Non è garantita la manutenzione delle linee precedenti.

Su GitHub apri **Security → Advisories → Report a vulnerability** se disponibile. Se manca, chiedi al proprietario di abilitare le segnalazioni riservate senza divulgare dettagli. Attendi un canale privato. Non inserire dettagli su vulnerabilità in issue o PR pubbliche.

Indica revisione, versione Windows, componente, impatto, permessi e riproduzione minima con dati fittizi. Non allegare credenziali, registri integrali o profili. Ferma le integrazioni coinvolte e sostituisci subito le chiavi esposte. Concorda la divulgazione dopo la verifica.

## Modello di sicurezza e limiti

- Il renderer gira con `contextIsolation`, sandbox e `webSecurity` attivi; il preload espone solo una lista consentita di canali IPC e il processo main convalida il mittente delle chiamate.
- Le azioni degli strumenti sono valutate nel processo main; le operazioni rischiose richiedono autorizzazione dall’archivio del main. Le chiavi dei fornitori e i segreti configurati sono cifrati a riposo con `safeStorage` di Electron dove previsto, ma la cartella del profilo non è cifrata integralmente.
- I plugin girano in un processo separato con restrizioni Node e i server MCP sono processi locali. Non sono una sandbox del sistema operativo: installa solo estensioni e server fidati.
- L’auto-sviluppo lavora su una copia isolata con build, test e backup/ripristino, ma controlli statici e test non garantiscono la sicurezza di codice arbitrario.
- L’autonomia totale amplia le azioni proposte dal modello eseguibili automaticamente: usala solo con input fidati e backup verificati. Consulta [privacy](docs/PRIVACY.it.md) e [limiti noti](docs/RELEASE.it.md) prima di attivare rete, schermo o autonomia.
