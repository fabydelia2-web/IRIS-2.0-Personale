# Installazione su Windows

[English](INSTALL.md)

## Installer ufficiale (Windows 10/11 x64)

Scarica **[IRIS-Setup.exe](https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/download/v3.2.0/IRIS-Setup.exe)** dalla [pagina release v3.2.0](https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/tag/v3.2.0). Prima di eseguirlo verifica origine, dimensione e SHA-256 con [distribuzioni ufficiali e verifica download](DISTRIBUTION.it.md). La release 3.2.0 pubblica anche `SHA256SUMS.txt`, `release-manifest.json` e un archivio sorgenti; la release precedente v3.1.1 resta di soli sorgenti.

**L’installer non è firmato digitalmente.** Windows può mostrare “editore sconosciuto” o un avviso SmartScreen. È atteso senza certificato di firma; non disattivare Defender, SmartScreen o UAC. Confronta lo SHA-256 con `SHA256SUMS.txt` e consulta [firma digitale](CODE-SIGNING.it.md).

Requisiti: Windows 10/11 a 64 bit e, per i download opzionali del primo avvio, accesso a Internet. Non servono Node.js, Python, Git o il terminale: l’installer include l’app, Electron e il runtime Python 3.11.9 con le librerie necessarie.

1. Fai doppio clic su `IRIS-Setup.exe`.
2. Scegli la lingua dell’installer (italiano o inglese), accetta la licenza MIT e scegli la cartella di installazione (il valore predefinito è `%LOCALAPPDATA%\Programs\IRIS 2.0 Personale` per un’installazione per utente senza privilegi di amministratore).
3. Scegli se creare il collegamento sul desktop. L’installer crea sempre i collegamenti nel menu Start e il disinstallatore.
4. Al termine puoi lasciare selezionata l’opzione per avviare IRIS.

Al primo avvio la guida bilingue mostra CPU, core, RAM e GPU rilevati e permette di scegliere italiano o inglese, scaricare i modelli vocali Vosk (`vosk-model-small-it-0.22` e `vosk-model-small-en-us-0.15`, Apache-2.0, circa 50 e 41 MB) e la voce Piper Paola (circa 64 MB) solo su richiesta. I pesi non sono inclusi nel setup per evitare un installer enorme; download e configurazione richiedono rete. Ollama non è incorporato: se è già installato, la guida può scaricare un modello gratuito Qwen2.5 (`qwen2.5:1.5b`, `3b` o `7b`) tramite l’API locale. In alternativa puoi configurare un fornitore cloud compatibile o installare Ollama dal sito ufficiale. Puoi anche saltare la configurazione e completarla più tardi in **Motori e API** e **Impostazioni**.

### Aggiornamenti e disinstallazione

- **Aggiornamento:** esegui il nuovo `IRIS-Setup.exe` sopra la versione esistente. L’installer rileva la cartella precedente e sostituisce i file dell’app; `%APPDATA%\IRIS 2.0 Personale` (memoria, note, configurazione, chiavi protette, preferenze) non viene toccato. I modelli vocali e le voci scaricati restano nella cartella profilo.
- **Disinstallazione:** usa **Impostazioni → App → App installate → IRIS 2.0 Personale → Disinstalla** oppure il collegamento nel menu Start. Il disinstallatore rimuove app, collegamenti e voce di registro, ma **non elimina** `%APPDATA%\IRIS 2.0 Personale` né altri dati personali. Se vuoi ripartire da zero elimina manualmente quella cartella solo dopo aver fatto backup.
- Non esiste un aggiornamento automatico in background: scarica le nuove versioni dalla pagina Releases ufficiale e verificale con i checksum.

### Verifica dell’installazione

Dopo l’installazione puoi controllare versione e integrità:

```powershell
(Get-Item "$env:LOCALAPPDATA\Programs\IRIS 2.0 Personale\IRIS 2.0 Personale.exe").VersionInfo |
  Format-List FileVersion, ProductVersion, ProductName
```

La versione file attesa è `3.2.0.0`. Sul profilo personale i dati restano in `%APPDATA%\IRIS 2.0 Personale`; consulta [privacy](PRIVACY.it.md), [soluzioni comuni](FAQ.it.md) e [note di rilascio](RELEASE.it.md).

## Avvio dai sorgenti su Windows

Puoi comunque compilare dai sorgenti. La [release v3.2.0](https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/tag/v3.2.0) e la precedente [v3.1.1](https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/tag/v3.1.1) pubblicano il codice sorgente; clona [github.com/fabydelia2-web/IRIS-2.0-Personale](https://github.com/fabydelia2-web/IRIS-2.0-Personale) o usa l’archivio sorgenti. Git non include pesi di modelli IA. Per una verifica più forte clona il commit con tag e confronta `git rev-parse HEAD` con il manifest, come descritto in [build verificabili](BUILD-VERIFICATION.it.md).

### Requisiti per i sorgenti

- Windows x64 con PowerShell.
- Node.js con npm. La versione di riferimento verificata e usata in CI è **26.2.0**; versioni più recenti possono funzionare ma non sono state provate.
- Rete per dipendenze npm, librerie native Vosk e runtime Electron.
- Per ricreare l’installer: Python 3.11 per le dipendenze del runtime incorporato e Inno Setup 6.7.4 con `ISCC.exe`. Dettagli in [build verificabili](BUILD-VERIFICATION.it.md).
- Facoltativi: Ollama su `http://127.0.0.1:11434` con un modello compatibile, microfono, modelli Vosk, voce Piper. Python 3.11 serve anche per gli script E2E Playwright facoltativi e alcuni controlli documenti.

### Compilazione e avvio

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

### Verifiche facoltative

Su un profilo Windows temporaneo esegui `npm.cmd test` (243 test Node nella revisione verificata). Con Python 3.11 e Playwright installati esegui `python scripts/check.py --voice --italiano` per provare l’app desktop con dispositivi audio simulati. Vedi la [guida tecnica](DEVELOPMENT.it.md) per i controlli aggiuntivi.

Al termine chiudi app e terminale. Il profilo Windows conserva i dati tra le sessioni; consulta [privacy](PRIVACY.it.md), [soluzioni comuni](FAQ.it.md) e [note di rilascio](RELEASE.it.md). Per rimuovere l’app elimina la cartella; valuta la cancellazione di `%APPDATA%\IRIS 2.0 Personale` solo se non ti servono memorie, note o chiavi.

Windows può avvisare che un pacchetto compilato localmente non è firmato (“editore sconosciuto”). È atteso senza certificato di firma; non disattivare Defender, SmartScreen o UAC. Vedi [firma digitale](CODE-SIGNING.it.md).
