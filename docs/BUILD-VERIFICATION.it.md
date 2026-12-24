# Build verificabili e provenienza delle release

[English](BUILD-VERIFICATION.md)

Questa guida spiega come la community può ricompilare IRIS 2.0 Personale, quali controlli sono già automatici e cosa manca prima di considerare verificabili le release binarie. È documentazione e proposta tecnica; non crea installer o release.

**Stato attuale (3.1.1):** pubblicata il 24 dicembre 2026 come release di soli sorgenti sul [repository canonico](https://github.com/fabydelia2-web/IRIS-2.0-Personale). La release include archivio sorgenti, `release-manifest.json` e `SHA256SUMS.txt`; non esiste alcun binario ufficiale. Il workflow Windows in `.github/workflows/windows.yml` verifica albero sorgente e pacchetto su un runner pulito per push su `main` e pull request. Non firma ancora binari, non pubblica release, non carica un manifest di hash e non genera attestazioni di provenienza.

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
- `scripts/build.cjs` compila processo main, preload e renderer con `esbuild` **0.28.2**, copia asset e script bridge Python e non minifica i bundle Node. `scripts/pack.cjs` costruisce una cartella portatile dal runtime Electron **45.8.2** installato localmente e riscrive icona e versione dell’eseguibile con `resedit` **3.1.1**.
- `scripts/archive.py` può creare ZIP locali di sorgenti e versione portatile più `SHA256SUMS.txt`; `scripts/export_full_source.py` crea un export locale dei sorgenti. Sono utilità di sviluppo, non una pipeline di release GitHub; `export_full_source.py` scrive anche in Documenti/Desktop dell’utente e non va usato senza adattamenti come strumento ufficiale di pubblicazione.
- Dependabot è configurato per aggiornamenti settimanali di npm e GitHub Actions (`.github/dependabot.yml`).

### Lacune note della pipeline attuale

- Il workflow non crea manifest di release, non carica allegati, non firma eseguibili e non registra provenienza GitHub della build.
- `scripts/pack.cjs` copia `models/` e `gateway/FreeLLMAPI-0.16.79/` automaticamente **se quelle cartelle esistono nella cartella di build**. Una build ufficiale deve partire da checkout pulito senza modelli o gateway locali, oppure decidere esplicitamente di includere componenti bloccati, revisionati, con hash, licenze e avvisi propri.
- Il workflow gira su `main` e sulle pull request; controlla l’esecuzione Actions per il commit con tag. L’archivio sorgenti e il manifest della 3.1.1 sono stati generati dal commit con tag e verificati prima della pubblicazione.
- Il pacchetto non è dimostrato riproducibile byte per byte. Vedi la valutazione sotto.
- Attualmente non esiste un certificato di firma del codice (vedi [firma digitale](CODE-SIGNING.it.md)).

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
- `npm.cmd test` deve riportare tutti i test superati e nessuno skip inatteso. L’istantanea 3.1.1 verificata ha riportato **243/243** superati.
- Confronta gli eventuali hash pubblicati di `dist/main.cjs`, `dist/preload.cjs` e `dist/app.js` con la tua build locale quando l’ambiente coincide. Se i byte differiscono, confronta la toolchain e segnala la differenza; non dare per scontata la piena riproducibilità finché non è provata.
- I controlli facoltativi sono elencati in [sviluppo](DEVELOPMENT.it.md). Ollama, modelli, microfono, risorse Vosk/Piper o GPU assenti significano copertura bloccata, non esito superato.

Per verificare localmente il pacchetto portatile:

```powershell
node scripts/pack.cjs
$v = (Get-Content package.json -Raw | ConvertFrom-Json).version
$dir = "release/IRIS Personale $v"
foreach ($file in 'main.cjs','preload.cjs','app.js') {
  $a = (Get-FileHash "dist/$file").Hash
  $b = (Get-FileHash "$dir/resources/app/dist/$file").Hash
  if ($a -ne $b) { throw "Hash diverso: $file" }
}
```

Creare una cartella portatile locale è consentito per prove, ma non è un binario ufficiale di release finché non proviene dal processo verificato del repository canonico e coincide con il suo manifest.

## Build riproducibili: valutazione attuale

**Fattori bloccati o deterministici**

- Le versioni e gli hash di integrità delle dipendenze sono bloccati in `package-lock.json`; `npm ci` installa esattamente l’albero del lockfile.
- La CI fissa Node.js 26.2.0 e Python 3.11; Electron è bloccato a 45.8.2 ed esbuild a 0.28.2.
- Le GitHub Actions sono bloccate a SHA completi di commit.
- I bundle main e preload non sono minificati; la minificazione del renderer usa un target esbuild fisso (`chrome135`).

**Fonti di variazione non ancora controllate**

- `node_modules/electron/install.js` scarica un runtime Electron binario da un host esterno. I suoi byte esatti dipendono dalla release e dall’artefatto di download; l’hash del runtime usato va registrato nel manifest di release.
- `scripts/pack.cjs` riscrive le risorse dell’eseguibile Electron (icona e metadati di versione) con `resedit`. Timestamp PE, ordine delle risorse e comportamento dello strumento vanno verificati prima di dichiarare pacchetti identici byte per byte.
- La creazione ZIP in `scripts/archive.py` e `scripts/export_full_source.py` eredita date di modifica del filesystem, ordine dei file e dettagli di compressione della piattaforma. Lo stesso albero sorgente può produrre ZIP con byte diversi in esecuzioni o macchine diverse.
- Cartelle opzionali locali (`models/`, `gateway/FreeLLMAPI-0.16.79/`) possono cambiare il contenuto del pacchetto se presenti durante `pack.cjs`.
- Fine riga del checkout Windows (`core.autocrlf`), versioni Node/npm diverse dalla CI e cache Electron locali possono influire sui byte di output.

**Conclusione:** le build dai sorgenti sono tracciabili tramite commit e lockfile e la CI può verificare la coerenza funzionale, ma **la riproducibilità byte per byte del pacchetto non è ancora garantita**. Non pubblicizzare le “build riproducibili” come proprietà completata. Verificala con doppie build controllate prima di affermarlo.

**Lavoro consigliato prima di dichiarare la riproducibilità**

1. Compila due volte su runner CI puliti e identici dallo stesso commit e confronta gli hash di ogni output.
2. Normalizza gli archivi: elenco file ordinato, timestamp fissi (per esempio una data di release derivata dal commit), impostazioni di compressione fisse e versioni degli strumenti documentate.
3. Registra gli hash degli input esterni della toolchain: archivio/binario runtime Electron, moduli nativi ed eventuali componenti opzionali inclusi.
4. Richiedi che la build di release giri senza `models/` o `gateway/` locali, salvo inclusione esplicita con versione bloccata e manifest.
5. Pubblica un registro di provenienza con gli hash di tutto ciò che differisce ancora.

## Pipeline proposta per le release ufficiali

Questa è una proposta per una futura modifica autorizzata; non è implementata e non crea ora alcuna release.

1. **Avvio:** tag protetto `vX.Y.Z` o `workflow_dispatch` con approvazione manuale sul repository canonico. Solo i manutentori con permesso di release possono eseguirlo; nessun job di release su pull request da fork.
2. **Controlli preliminari:** verifica che il tag punti al commit atteso, albero pulito, versione coerente in `package.json`/`CHANGELOG.md`/note di rilascio e file di licenza/avvisi corrispondenti.
3. **Build e test:** checkout pulito, `npm ci`, `npm audit`, installazione Electron, build, test Node e verifiche E2E/smoke documentate; registra versioni degli strumenti e timestamp UTC.
4. **Firma:** se esiste un certificato, firma eseguibili Windows finali e installer con SHA-256 e marca temporale RFC 3161 usando una chiave protetta (vedi [firma digitale](CODE-SIGNING.it.md)).
5. **Pacchetto:** crea gli archivi finali in ambiente pulito; assicurati che non contengano profili personali, log, modelli locali o binari non approvati. Firma gli eseguibili prima di creare lo ZIP.
6. **Manifest:** calcola dimensione in byte e SHA-256 sugli esatti file finali; genera `release-manifest.json` e `SHA256SUMS.txt` con commit, tag, versione, date di build/pubblicazione, esecuzione workflow, ambiente, changelog e provenienza.
7. **Attestazione/provenienza (facoltativa dove supportata):** usa GitHub Artifact Attestations o un registro di provenienza firmato equivalente legato all’identità del workflow; registra l’identificativo nel manifest.
8. **Release bozza:** carica file, manifest e note in una bozza; riscaricali da GitHub in una cartella pulita e ricalcola gli hash. Pubblica solo dopo approvazione del proprietario, con protezione di release immutabile se disponibile.
9. **Minimo privilegio:** `contents: read` per i job di verifica; ambiente di release con permessi separati e approvazione manuale per firma/pubblicazione; nessun segreto di firma a lunga durata nei workflow ordinari delle pull request.

La checklist di pubblicazione in [PUBLISH.it.md](PUBLISH.it.md) andrà aggiornata quando questa pipeline sarà autorizzata e realizzata.

## Dipendenze, licenze e componenti esterni

- Ogni pacchetto npm incluso proviene dall’albero del lockfile con verifica di integrità; `docs/dependencies.csv` e [LICENSES.it.md](LICENSES.it.md) documentano versioni e licenze.
- Il repository sorgente non contiene runtime Electron, pesi di modelli, modelli Vosk, runtime/voci Piper, FreeLLMAPI né DLL native da cartelle locali. I componenti opzionali scaricati separatamente sono fuori dal commit sorgente e devono essere verificati dall’utente dalle fonti originali.
- Se un pacchetto ufficiale includerà un componente opzionale, versione esatta, URL sorgente, SHA-256 e licenza/avvisi dovranno essere aggiunti al manifest e alla revisione di release. Non includere modelli o cartelle gateway locali dello sviluppatore.
- `scripts/pack.cjs` copia i testi di licenza delle dipendenze nella build portatile; la revisione di release deve confermare che Electron/Chromium, Koffi, librerie native Vosk, unpdf/PDF.js e componenti opzionali abbiano i propri avvisi nel pacchetto finale.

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
