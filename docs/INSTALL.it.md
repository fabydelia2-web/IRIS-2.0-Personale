# Avvio dai sorgenti su Windows

[English](INSTALL.md)

**SETUP.exe o installer non sono disponibili per la 3.1.1.** La [release ufficiale v3.1.1](https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/tag/v3.1.1) è di soli sorgenti: usa l’archivio sorgenti della release oppure clona [github.com/fabydelia2-web/IRIS-2.0-Personale](https://github.com/fabydelia2-web/IRIS-2.0-Personale). Uno ZIP dei sorgenti richiede una compilazione; nessuno ZIP portatile o eseguibile fa parte di questa release. Git non include pesi di modelli IA.

Prima di usare qualsiasi archivio o eseguibile, controlla origine e integrità con [distribuzioni ufficiali e verifica download](DISTRIBUTION.it.md). Qualsiasi eseguibile che si presenti come installer di IRIS fuori dalla pagina Releases del repository canonico **non** è una release ufficiale. Per una verifica più forte dei sorgenti clona il commit con tag e confronta `git rev-parse HEAD` con il manifest, come descritto in [build verificabili](BUILD-VERIFICATION.it.md).

## Requisiti

- Windows x64 con PowerShell.
- Node.js con npm. La versione di riferimento verificata e usata in CI è **26.2.0**; versioni più recenti possono funzionare ma non sono state provate.
- Rete per dipendenze npm, librerie native Vosk e runtime Electron.
- Facoltativi: Ollama su `http://127.0.0.1:11434` con un modello compatibile, microfono e risorse Vosk, runtime/voce Piper per la sintesi neurale. Python 3.11 serve solo per gli script E2E Playwright facoltativi e alcuni controlli documenti.
- Non sono stati stabiliti requisiti minimi di RAM o GPU; dimensione e quantizzazione del modello dominano i requisiti.

## Compilazione e avvio

1. Estrai l’archivio verificato o clona la revisione in una **cartella nuova e vuota** e apri PowerShell accanto a `package.json`. Usa un account Windows standard. Non estrarre in una cartella di progetto personale o nel profilo utente.

2. Esegui una riga alla volta e fermati in caso di errore. `npm ci` sostituisce `node_modules`. `IRIS_ISOLATED_BUILD=1` impedisce a build e pacchetto di modificare i collegamenti sul desktop.

```powershell
$env:IRIS_ISOLATED_BUILD = '1'
npm.cmd ci
node node_modules/electron/install.js
npm.cmd start
```

In alternativa, dopo l’installazione delle dipendenze, fai doppio clic su `run_build.bat` nella radice: esegue la build con il flag isolato e usa `C:\Program Files\nodejs\node.exe` se presente, altrimenti `node` da `PATH`. Esegue solo la build, non avvia IRIS.

3. In **Motori e API** scegli la modalità locale. Per Ollama controlla che il servizio risponda su `http://127.0.0.1:11434` e seleziona un modello elencato. Invia un breve messaggio in **Assistente**. La sola apertura della finestra non conferma che il modello risponda.

4. Per la voce controlla permessi del microfono, ingresso e uscita in **Impostazioni**. Il riconoscimento locale richiede risorse Vosk compatibili. Se mancano, inizia dal testo.

## Verifiche facoltative

Su un profilo Windows temporaneo esegui `npm.cmd test` (243 test Node nella revisione verificata). Con Python 3.11 e Playwright installati esegui `python scripts/check.py --voice --italiano` per provare l’app desktop con dispositivi audio simulati. Vedi la [guida tecnica](DEVELOPMENT.it.md) per i controlli aggiuntivi.

Al termine chiudi app e terminale. Il profilo Windows conserva i dati tra le sessioni; consulta [privacy](PRIVACY.it.md), [soluzioni comuni](FAQ.it.md) e [note di rilascio](RELEASE.it.md). Per rimuovere l’app elimina la cartella; valuta la cancellazione di `%APPDATA%\IRIS 2.0 Personale` solo se non ti servono memorie, note o chiavi.

Windows può avvisare che un pacchetto compilato localmente non è firmato (“editore sconosciuto”). È atteso senza certificato di firma; non disattivare Defender, SmartScreen o UAC. Vedi [firma digitale](CODE-SIGNING.it.md).
