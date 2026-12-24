# Dove finiscono i dati

[English](PRIVACY.md)

## Sul PC

Di norma IRIS usa `%APPDATA%\IRIS 2.0 Personale`. Conversazioni e filo condiviso (`Chat/iris_memory.json`, `living-memory.json`), memorie, conoscenza operativa (`operational-knowledge.json`), tempi per richiesta (`telemetry.json`), note, preferenze, agenda e registri diagnostici possono restare dopo la chiusura. Tempi ed errori possono rivelare dettagli delle attività. Gli strumenti possono creare file altrove, incluso `C:\IRIS\Attivita` per i risultati delle attività. Considera privati anche backup e schermate.

Electron `safeStorage` protegge le chiavi salvate dei fornitori, la configurazione Telegram, i dati di identità e l’archivio dei fatti permanenti dove viene scritto. Note, cronologia chat, alcuni export e file precedenti in chiaro restano leggibili dall’account Windows. `safeStorage` non cifra l’intera cartella né protegge i dati in uso nella sessione attiva. Non inviare il profilo a nessuno; revoca le credenziali esposte presso il servizio che le ha emesse.

IRIS non usa un servizio remoto di analytics o telemetria: la diagnostica dei tempi viene scritta solo nel profilo locale. Le richieste esterne avvengono solo tramite le funzioni e i fornitori configurati.

## Fuori dal PC

- **Inferenza locale:** usa l’indirizzo configurato. Un indirizzo Ollama remoto invia richieste a un altro computer. La visione locale usa OCR e modello locali.
- **Fornitori cloud e fallback:** in modalità gratuita o ibrida il fornitore scelto o di riserva può ricevere la richiesta, scambi precedenti non riservati al dispositivo, contesto operativo e risultati degli strumenti. La composizione standard dei messaggi cloud esclude profilo locale e memoria personale, ma ciò che incolli nella richiesta può comunque essere inviato. Le descrizioni degli strumenti attivi fanno parte del catalogo inviato a un fornitore online autorizzato.
- **Strumenti web e mappa:** le ricerche web trasmettono le parole cercate; `web_lookup` interroga la pagina HTML pubblica di DuckDuckGo; `weather` invia la località a Open-Meteo per geocodifica e condizioni attuali.
- **Voce:** i fornitori cloud di sintesi ricevono il testo da leggere. Telegram gestisce messaggi e può trasportare file o schermate. Estensioni e server MCP hanno destinazioni e permessi propri. Si applicano le regole di conservazione del destinatario.

Per dati sensibili verifica indirizzo e fallback, disattiva strumenti di rete, accesso allo schermo, Telegram e autonomia e controlla **Memoria**. L’inferenza locale da sola non garantisce il funzionamento offline. Usa dati fittizi nelle prove. Puoi eliminare singole note/memorie nell’app o rimuovere la cartella del profilo dopo aver chiuso IRIS.
