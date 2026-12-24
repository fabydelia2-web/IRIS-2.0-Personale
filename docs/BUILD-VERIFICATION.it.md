# Build verificabili e provenienza delle release

[English](BUILD-VERIFICATION.md)

Questa guida spiega come la community può ricompilare IRIS 2.0 Personale, quali controlli sono automatici e come viene costruito l’installer ufficiale.

**Stato attuale (3.2.0):** pubblicata il 24 dicembre 2026 sul [repository canonico](https://github.com/fabydelia2-web/IRIS-2.0-Personale) con installer Windows ufficiale **non firmato** `IRIS-Setup.exe`, `release-manifest.json`, `SHA256SUMS.txt` e archivio sorgenti. La precedente release 3.1.1 resta di soli sorgenti. Il workflow `.github/workflows/windows.yml` verifica albero sorgente e pacchetto su un runner pulito per push su `main` e pull request. Il workflow `.github/workflows/installer.yml`, attivato da tag `v*` o manualmente, costruisce e pubblica l’installer per le release future con manifest e checksum; non firma ancora i binari e non genera attestazioni di provenienza.

## Catena di fiducia di una release

Una release è tracciabile quando un utente può seguire ogni passaggio senza indovinare:

```text
tag annotato o firmato
        ↓
commit Git esatto (albero pulito)
        ↓
esecuzione GitHub Actions / ambiente di build locale registrato
        ↓
output di build + pacchetti finali (byte definitivi)
        ↓
release-manifest.json + SHA256SUMS.txt (hash dei byte finali)
        ↓
eventuale firma Authenticode Windows + marca temporale
        ↓
GitHub Release sul repository canonico
```

Ogni nota di rilascio e manifest deve contenere SHA completo del commit, tag, versione, data UTC di build, data UTC di pubblicazione, link all’elenco modifiche, hash degli allegati e stato della firma. Una release costruita da un albero di lavoro sporco o da una cartella locale non registrata non deve essere presentata come ufficiale.

## Cosa esiste già nel repository

- `package-lock.json` blocca **178** voci di dipendenze con URL del registro npm e integrità SHA-512. `docs/dependencies.csv` riproduce quell’inventario ed è controllato da `.github/check.py`.
- `.github/workflows/windows.yml` blocca ogni GitHub Action a uno SHA completo di commit, usa `permissions: contents: read`, imposta `IRIS_ISOLATED_BUILD=1`, usa Node.js **26.2.0** e Python **3.11**, poi esegue:
  - `python .github/check.py` (inventario dipendenze, link bilingui, percorsi bloccati, scansione di schemi di segreti sugli oggetti Git);
  - `npm.cmd audit --audit-level=moderate`;
  - `npm.cmd ci`;
  - `node node_modules/electron/install.js`;
  - `npm.cmd run build`;
  - `npm.cmd test` (243 test Node nell’istantanea verificata);
  - `node scripts/pack.cjs`;
  - un controllo post-pacchetto che la versione file dell’eseguibile corrisponda a `package.json` e che `dist/main.cjs`, `dist/preload.cjs` e `dist/app.js` coincidano con le copie in `release/IRIS Personale <version>`.
- `scripts/build.cjs` compila processo main, preload e renderer con `esbuild` **0.28.2**, copia asset e script bridge Python e non minifica i bundle Node. `scripts/pack.cjs` costruisce una cartella portatile dal runtime Electron **45.8.2** installato localmente, riscrive icona e versione dell’eseguibile con `resedit` **3.1.1** e include il runtime Python incorporato.
- `scripts/runtime.cjs` costruisce `build/python-runtime` da Python embedded **3.11.9** (URL e SHA-256 bloccati: `009d6bf7e3b2ddca3d784fa09f90fe54336d5b60f0e0f305c37f400bf83cfd3b`) e dalle dipendenze bloccate in `requirements-runtime.txt`; produce `THIRD_PARTY_LICENSES.txt` e la cartella `LICENSES`, poiché `pack.cjs` copia il runtime in `resources/python` e l’inventario in `Licenze/Python-runtime.txt`.
- `installer/IRIS-Setup.iss` e `scripts/installer.cjs` compilano l’installer per utente Windows 10/11 x64 con Inno Setup **6.7.4**, verificano la presenza di app e runtime Python e generano `release/IRIS-Setup.exe` più `SHA256SUMS.txt`. `scripts/release-manifest.cjs` genera `release-manifest.json` sugli asset finali. L’installer non è firmato.
- `.github/workflows/installer.yml` esegue su tag `v*` o `workflow_dispatch`: controlli, build, runtime Python, pacchetto, download verificato di Inno Setup 6.7.4, compilazione installer, prova di installazione/disinstallazione silenziosa, generazione manifest, upload artifact e pubblicazione degli asset sulla release del tag. Non tocca release esistenti di altri tag.
- `scripts/archive.py` può creare ZIP locali di sorgenti e versione portatile più `SHA256SUMS.txt`; `scripts/export_full_source.py` crea un export locale dei sorgenti. Sono utilità di sviluppo, non una pipeline di release GitHub; `export_full_source.py` scrive anche in Documenti/Desktop dell’utente e non va usato senza adattamenti come strumento ufficiale di pubblicazione.
- Dependabot è configurato per aggiornamenti settimanali di npm e GitHub Actions (`.github/dependabot.yml`).

### Lacune note della pipeline attuale

- L’installer e l’eseguibile non sono firmati: non esiste un certificato di firma del codice (vedi [firma digitale](CODE-SIGNING.it.md)). Il workflow non registra attestazioni di provenienza GitHub.
- `scripts/pack.cjs` copia `models/` e `gateway/FreeLLMAPI-0.16.79/` automaticamente **se quelle cartelle esistono nella cartella di build** in modalità non pacchettizzata; l’app pacchettizzata ignora `models/` locale e scarica i modelli Vosk nel profilo. Una build ufficiale deve comunque partire da checkout pulito senza modelli o gateway locali, oppure includere esplicitamente componenti bloccati con hash, licenze e avvisi.
- Il workflow `windows.yml` gira su `main` e pull request; `installer.yml` gira sui tag. La release 3.2.0 è stata costruita e verificata localmente sulla copia pubblica e pubblicata dal manutentore; il workflow installer è pronto per le release future.
- L’installer non è dimostrato riproducibile byte per byte (timestamp, compressione LZMA2, runtime Electron, wheel Python). Vedi la valutazione sotto.
- La prova su macchina virtuale/Windows pulita non è stata eseguita per la 3.2.0; sono stati usati percorso e profilo di test dedicati sulla macchina di build. Le future release dovrebbero aggiungere una prova su runner pulito o VM.

## Ricompilare e verificare dai sorgenti

Usa un profilo Windows temporaneo o una macchina virtuale pulita, una cartella nuova e vuota e il tag esatto della release. Non riutilizzare una cartella di progetto personale.

```powershell
git clone <url-repository-canonico> iris-verify
Set-Location .\iris-verify
git checkout <tag>
git rev-parse HEAD
git status --porcelain

$env:IRIS_ISOLATED_BUILD = '1'
npm.cmd ci
npm.cmd audit --audit-level=moderate
node node_modules/electron/install.js
npm.cmd run build
npm.cmd test
```

Requisiti:

- `git rev-parse HEAD` deve coincidere con il commit del manifest di release.
- `git status --porcelain` deve essere vuoto.
- `npm.cmd ci` deve terminare con codice 0; sostituisce `node_modules` in base al lockfile.
- `npm.cmd test` deve riportare tutti i test superati e nessuno skip inatteso. L’istantanea 3.2.0 verificata ha riportato **243/243** superati.
- Confronta gli eventuali hash pubblicati di `dist/main.cjs`, `dist/preload.cjs` e `dist/app.js` con la tua build locale quando l’ambiente coincide. Se i byte differiscono, confronta la toolchain e segnala la differenza; non dare per scontata la piena riproducibilità finché non è provata.
- I controlli facoltativi sono elencati in [sviluppo](DEVELOPMENT.it.md). Ollama, modelli, microfono, risorse Vosk/Piper o GPU assenti significano copertura bloccata, non esito superato.

Per verificare localmente il pacchetto portatile e, se hai Python 3.11 e Inno Setup 6.7.4, ricostruire l’installer:

```powershell
node scripts/pack.cjs
$v = (Get-Content package.json -Raw | ConvertFrom-Json).version
$dir = "release/IRIS Personale $v"
foreach ($file in 'main.cjs','preload.cjs','app.js') {
  $a = (Get-FileHash "dist/$file").Hash
  $b = (Get-FileHash "$dir/resources/app/dist/$file").Hash
  if ($a -ne $b) { throw "Hash diverso: $file" }
}
# Solo per ricreare il setup: richiede Inno Setup 6.7.4
node scripts/runtime.cjs
node scripts/pack.cjs
$env:IRIS_OFFICIAL = '1'
node scripts/installer.cjs
node scripts/release-manifest.cjs
Get-FileHash -Algorithm SHA256 -LiteralPath .\release\IRIS-Setup.exe
```

La cartella portatile locale è per prove; l’installer è ufficiale solo se pubblicato dalla pagina Releases del repository canonico e coincide con manifest e checksum. Il runtime Python può essere riutilizzato se `build/python-runtime/.runtime-ready` esiste; usa `node scripts/runtime.cjs --force` per ricrearlo.

## Build riproducibili: valutazione attuale

**Fattori bloccati o deterministici**

- Le versioni e gli hash di integrità delle dipendenze sono bloccati in `package-lock.json`; `npm ci` installa esattamente l’albero del lockfile.
- La CI fissa Node.js 26.2.0 e Python 3.11; Electron è bloccato a 45.8.2 ed esbuild a 0.28.2.
- Le GitHub Actions sono bloccate a SHA completi di commit.
- I bundle main e preload non sono minificati; la minificazione del renderer usa un target esbuild fisso (`chrome135`).

**Fonti di variazione non ancora controllate**

- `node_modules/electron/install.js` scarica un runtime Electron binario da un host esterno. I suoi byte esatti dipendono dalla release e dall’artefatto di download; l’hash del runtime usato andrebbe registrato nel manifest di release.
- `scripts/pack.cjs` riscrive le risorse dell’eseguibile Electron (icona e metadati di versione) con `resedit`. Timestamp PE, ordine delle risorse e comportamento dello strumento vanno verificati prima di dichiarare pacchetti identici byte per byte.
- `scripts/runtime.cjs` scarica Python embedded (hash bloccato) e wheel Python da PyPI: le wheel sono bloccate per versione ma possono includere timestamp o metadati non deterministici. `scripts/installer.cjs` usa Inno Setup/LZMA2, che può produrre byte diversi tra versioni o ambienti.
- La creazione ZIP in `scripts/archive.py` e `scripts/export_full_source.py` eredita date di modifica del filesystem, ordine dei file e dettagli di compressione della piattaforma.
- Cartelle opzionali locali (`models/`, `gateway/FreeLLMAPI-0.16.79/`) possono cambiare il contenuto del pacchetto se presenti durante `pack.cjs` in modalità non isolata.
- Fine riga del checkout Windows (`core.autocrlf`), versioni Node/npm/Python diverse dalla CI e cache locali possono influire sui byte di output.

**Conclusione:** le build dai sorgenti sono tracciabili tramite commit e lockfile e la CI può verificare la coerenza funzionale, ma **la riproducibilità byte per byte del pacchetto non è ancora garantita**. Non pubblicizzare le “build riproducibili” come proprietà completata. Verificala con doppie build controllate prima di affermarlo.

**Lavoro consigliato prima di dichiarare la riproducibilità**

1. Compila due volte su runner CI puliti e identici dallo stesso commit e confronta gli hash di ogni output.
2. Normalizza gli archivi: elenco file ordinato, timestamp fissi (per esempio una data di release derivata dal commit), impostazioni di compressione fisse e versioni degli strumenti documentate.
3. Registra gli hash degli input esterni della toolchain: archivio/binario runtime Electron, moduli nativi ed eventuali componenti opzionali inclusi.
4. Richiedi che la build di release giri senza `models/` o `gateway/` locali, salvo inclusione esplicita con versione bloccata e manifest.
5. Pubblica un registro di provenienza con gli hash di tutto ciò che differisce ancora.

## Pipeline delle release ufficiali

Il workflow `.github/workflows/installer.yml` implementa la pipeline per le release future con tag `vX.Y.Z` o `workflow_dispatch`. Non modifica release di tag precedenti e non parte da pull request.

1. **Avvio:** push di un tag `v*` o `workflow_dispatch` sul repository canonico; `permissions: contents: write` è limitato al job di release. Le action sono bloccate a SHA completi.
2. **Controlli preliminari:** verifica che il tag esista, che `v` + versione in `package.json` coincida con il tag e che `CHANGELOG.md`, README e note di rilascio riportino la versione; esegue `python .github/check.py`, `npm audit` e la suite Node.
3. **Build e runtime:** `npm ci`, installazione Electron, build, test, `node scripts/runtime.cjs` (Python embedded con hash bloccato e `requirements-runtime.txt`), `node scripts/pack.cjs`.
4. **Installer:** scarica Inno Setup 6.7.4 dall’URL ufficiale, verifica SHA-256 `a549929319f9120716677c685535ca4671e4b937b5fdc87e2585f32d8eb30e8c`, installa in modalità current-user e compila con `node scripts/installer.cjs`.
5. **Firma:** assente per la 3.2.0. Se in futuro esiste un certificato, firmare l’eseguibile app e poi l’installer prima di calcolare gli hash (vedi [firma digitale](CODE-SIGNING.it.md)).
6. **Verifica installer:** installazione silenziosa in un percorso con spazi, controllo versione file `3.2.0.0`, collegamenti, avvio di prova e disinstallazione; verifica `Get-AuthenticodeSignature` e che il profilo dati non venga rimosso.
7. **Manifest e checksum:** `node scripts/release-manifest.cjs` calcola dimensione e SHA-256 sugli asset finali e genera `release-manifest.json`; `SHA256SUMS.txt` è già prodotto da `installer.cjs`.
8. **Pubblicazione:** carica `IRIS-Setup.exe`, `SHA256SUMS.txt` e `release-manifest.json` sulla release del tag (creandola se manca); riscarica gli asset e ricalcola gli hash come controllo post-pubblicazione. Per la 3.2.0 la pubblicazione è stata eseguita dal manutentore dopo le verifiche locali documentate in [note di rilascio](RELEASE.it.md).
9. **Minimo privilegio:** `contents: read` per i job di verifica; nessun segreto di firma nei workflow delle pull request. Eventuali attestazioni di provenienza GitHub restano da aggiungere.

## Dipendenze, licenze e componenti esterni

- Ogni pacchetto npm incluso proviene dall’albero del lockfile con verifica di integrità; `docs/dependencies.csv` e [LICENSES.it.md](LICENSES.it.md) documentano versioni e licenze.
- L’installer include il runtime Python 3.11.9 incorporato con le dipendenze bloccate in `requirements-runtime.txt`; `scripts/runtime.cjs` scrive l’inventario e copia i testi di licenza in `Licenze/Python-runtime.txt` e `Licenze/` dell’app installata.
- Il repository sorgente non contiene runtime Electron, pesi di modelli, modelli Vosk, runtime/voci Piper, FreeLLMAPI né DLL native da cartelle locali. I modelli Vosk e la voce Piper vengono scaricati su richiesta al primo avvio con verifica di dimensione e SHA-256 per Vosk; Ollama resta esterno.
- Non includere modelli o cartelle gateway locali dello sviluppatore nella build ufficiale. Se un pacchetto ufficiale includerà un componente opzionale, versione esatta, URL sorgente, SHA-256 e licenza/avvisi dovranno essere aggiunti al manifest e alla revisione di release.
- `scripts/pack.cjs` copia i testi di licenza delle dipendenze nella build portatile; la revisione di release deve confermare che Electron/Chromium, Koffi, librerie native Vosk, unpdf/PDF.js, Python e wheel incluse abbiano i propri avvisi nel pacchetto finale.

## Checklist del manutentore prima di pubblicare

- [ ] Il tag di release punta al commit revisionato sul repository canonico.
- [ ] La CI è passata su quel commit esatto; log/esecuzione del workflow registrati.
- [ ] La build proviene da albero e runner puliti senza dati personali, modelli locali o cartelle gateway non approvate.
- [ ] Test Node e controlli E2E richiesti superati; lacune documentate con onestà.
- [ ] Versione, changelog, note di rilascio e file di licenza/avvisi coincidono.
- [ ] Eseguibili/installer firmati con certificato e marca temporale documentati (se la firma è attiva), oppure esplicitamente marcati `unsigned`.
- [ ] Dimensioni in byte e SHA-256 finali calcolati **dopo** firma e pacchetto, sui file effettivamente caricati.
- [ ] Allegati della bozza riscaricati e hash ricalcolati con successo.
- [ ] Manifest, commit, data di build, data di pubblicazione e provenienza pubblicati con la release.
- [ ] Pagina pubblica controllata come visitatore senza accesso.
