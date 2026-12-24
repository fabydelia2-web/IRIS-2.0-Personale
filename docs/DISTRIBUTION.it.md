# Distribuzioni ufficiali, download e verifica

[English](DISTRIBUTION.md)

**Your PC. Your AI. Your Rules.**

**Stato attuale (3.1.1):** pubblicata il 24 dicembre 2026 come **release di soli sorgenti** sul [repository GitHub canonico](https://github.com/fabydelia2-web/IRIS-2.0-Personale) ([release v3.1.1](https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/tag/v3.1.1)). Non sono pubblicati installer, eseguibili firmati o binari portatili ufficiali. Compila dai sorgenti con la [guida Windows](INSTALL.it.md). Gli allegati della release sono archivio sorgenti, `release-manifest.json` e `SHA256SUMS.txt`; eseguibili o vecchi ZIP locali non verificati **non** sono allegati ufficiali di release.

## Canali ufficiali

L’unico canale ufficiale di distribuzione è la **pagina GitHub Releases del repository canonico di IRIS 2.0 Personale**, insieme ai tag e ai commit Git di quel repository.

- L’URL del repository canonico è [github.com/fabydelia2-web/IRIS-2.0-Personale](https://github.com/fabydelia2-web/IRIS-2.0-Personale) ed è riportato nel README pubblicato, nei metadati del repository e in ogni manifest di release. La pagina ufficiale della release 3.1.1 è https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/tag/v3.1.1.
- Una release è ufficiale solo se compare in quella pagina Releases, è costruita dal tag e dal commit indicati nel manifest ed è accompagnata dai file elencati nel manifest.
- Nessun sito web, mirror, store, account social, canale di messaggistica o servizio di download di terzi è ufficiale, salvo elenco esplicito del manutentore nel repository canonico.
- Gli archivi automatici “Source code” di GitHub sono generati dal tag della release. Un archivio sorgenti aggiuntivo allegato dal progetto deve avere dimensione in byte e SHA-256 propri nel manifest.

## Come riconoscere una release ufficiale

Controlla tutti i punti applicabili prima di eseguire un file:

1. **Origine:** il link di download parte dalla pagina Releases del repository canonico, non da mirror, link accorciati, messaggi, annunci di ricerca o pagine di terzi.
2. **Versione e tag:** tag, versione nelle note di rilascio, `package.json`, versione dell’applicazione e metadati del file Windows coincidono.
3. **Commit:** manifest e note indicano il commit Git esatto; il tag punta a quel commit.
4. **Manifest:** ogni file scaricato compare in `release-manifest.json` e/o `SHA256SUMS.txt` con nome esatto, dimensione in byte e SHA-256.
5. **Integrità:** lo SHA-256 del file effettivamente scaricato coincide con il manifest. Ricalcolalo; non fidarti di un hash mostrato solo in uno screenshot, video o messaggio.
6. **Firma quando disponibile:** se il progetto pubblica binari firmati, controlla lo stato Authenticode di Windows e confronta l’identità del firmatario con quella dichiarata nel manifest. Vedi [firma digitale](CODE-SIGNING.it.md).
7. **Stato della release:** se una release è draft, pre-release o non verificata, considerala non approvata per l’uso generale.

Per la 3.1.1 non esiste alcun binario ufficiale da riconoscere: come allegati ufficiali sono pubblicati solo archivio sorgenti, manifest di release e file di checksum. Una build creata da un utente o da un membro della community a partire dai sorgenti MIT è legittima, ma è una **build locale o indipendente**, non un binario ufficiale di release.

## Fork e versioni della community

La [licenza MIT](../LICENSE) permette a chiunque di studiare, modificare, creare fork, riscrivere e distribuire IRIS, comprese versioni personalizzate o sperimentali, conservando gli avvisi di copyright e licenza. Non serve il permesso del manutentore per iniziare.

Per proteggere gli utenti ed evitare confusione:

- Un fork o una build modificata deve dichiararsi chiaramente **indipendente / non ufficiale**. Non deve presentarsi come release ufficiale di IRIS né suggerire approvazione dei manutentori senza una dichiarazione esplicita di questi ultimi.
- Un fork dovrebbe pubblicare la propria revisione sorgente, le modifiche, gli avvisi di licenza, le istruzioni di compilazione e gli hash SHA-256, e dichiarare la propria politica di sicurezza e assistenza.
- I fork possono mantenere la licenza e le attribuzioni richieste dalla MIT, ma i manutentori del repository ufficiale non sono responsabili del loro codice, binari o supporto.
- Un file chiamato “IRIS” o con la stessa icona non è necessariamente ufficiale. Verifica proprietario del repository, pagina Releases, commit e manifest.
- Se qualcuno presenta una build non ufficiale come ufficiale, non eseguirla; segnala la pagina ingannevole alla piattaforma che la ospita e, se utile, al manutentore in privato.

Questa separazione protegge entrambe le libertà: la community può sperimentare e distribuire liberamente, mentre gli utenti possono riconoscere quali build provengono dal repository ufficiale.

## Versioni obsolete, modificate o non verificate

| Segnale | Cosa può significare | Cosa fare |
| --- | --- | --- |
| Versione più vecchia dell’ultima release approvata | Build obsoleta senza correzioni | Usa l’ultima release approvata o compila i sorgenti attuali |
| File non elencato nel manifest | Allegato non ufficiale o modificato | Non considerarlo ufficiale; verifica l’origine |
| SHA-256 diverso | Download corrotto, sostituito o modificato | Eliminalo e scarica di nuovo solo dalla pagina ufficiale |
| Metadati di versione diversi dalla release | File mescolati o ricostruiti | Non eseguirlo; segnala la fonte |
| “Editore sconosciuto” o firma non valida | Build non firmata, auto-firmata o manomessa | Verifica sorgente/hash; non disattivare le protezioni Windows |
| Tag che non punta al commit dichiarato | Provenienza sorgente incerta | Non fidarti; chiedi al manutentore in un canale non pubblico per la sicurezza |
| Vecchio EXE/ZIP locale da una cartella di sviluppo | Artefatto obsoleto e non firmato | Non distribuirlo né trattarlo come allegato di release |
| Archivio protetto da password o istruzioni per disattivare Defender/UAC | Schema di distribuzione sospetto | Non aprirlo; eliminalo e segnalalo |
| Download da mirror, chat, URL accorciato o sito di “crack” | Origine ignota o build modificata | Non usarlo; scarica solo dalla pagina Releases canonica |

Un membro della community può pubblicare legalmente una build modificata con licenza MIT, ma resta una build indipendente. Diventa ingannevole solo se viene presentata come ufficiale o nasconde le differenze.

## Manifest di integrità per le future release

Ogni futura release deve pubblicare un `release-manifest.json` leggibile da macchina e un `SHA256SUMS.txt` generati sui **file finali effettivamente allegati alla release**. Gli hash calcolati prima della firma, prima del pacchetto definitivo o su una copia diversa non sono validi.

Campi obbligatori del manifest:

| Campo | Significato |
| --- | --- |
| `schema` | Versione del formato manifest |
| `project` | `IRIS 2.0 Personale` |
| `version` | Versione esatta del programma, es. `3.1.1` |
| `tag` | Tag della release, es. `v3.1.1` |
| `commit` | SHA completo del commit Git (40 caratteri) usato per la build |
| `build_date_utc` | Data e ora di fine compilazione in UTC |
| `publish_date_utc` | Data e ora di pubblicazione in UTC, compilata prima di pubblicare |
| `workflow_run` | URL o identificativo dell’esecuzione di build, oppure `manual` con motivo |
| `environment` | Sistema operativo, architettura, versioni di Node.js, npm, Python e strumenti di firma |
| `dependencies` | Riferimento al digest di `package-lock.json` e all’esito dell’audit dipendenze |
| `changelog` | Link alla sezione corrispondente di `CHANGELOG.md` o alle note di rilascio |
| `assets` | Elenco con `filename`, `type`, `bytes`, `sha256` e `signed` per ogni allegato |
| `source_archive` | Nome file e SHA-256 di eventuali archivi sorgenti allegati |
| `signer` | Identità/soggetto del certificato e stato della marca temporale, oppure `unsigned` |
| `official` | `true` solo per build pubblicate dal repository canonico |

`SHA256SUMS.txt` usa una riga per ogni file finale:

```text
<sha256-di-64-caratteri-hex>  <nome-file-esatto>
```

Anche il manifest è un allegato della release. Pubblicalo sulla pagina Releases e cita il suo hash o la copia nel repository/tag nelle note di rilascio o nei metadati del commit, così da legarlo allo stesso commit. Se la piattaforma offre release immutabili, abilita questa protezione. Un manifest salvato soltanto accanto al binario su un mirror non verificato non stabilisce fiducia.

### Procedura di generazione e ricontrollo

1. Compila da un checkout pulito del commit con tag; registra SHA completo, versioni degli strumenti e data UTC di build.
2. Firma gli eseguibili Windows finali e l’eventuale installer prima di creare gli archivi: la firma modifica i byte dei file.
3. Congela gli archivi finali. Non rinominarli, ricomprimerli o modificarli dopo il calcolo degli hash.
4. Calcola dimensione in byte e SHA-256 di ciascun file esatto che verrà caricato; scrivi `release-manifest.json` e `SHA256SUMS.txt`.
5. Carica file e manifest in una release **bozza**.
6. Scarica gli allegati della bozza da GitHub in una cartella pulita e ricalcola dimensione e SHA-256. Se qualcosa differisce, fermati e ripeti build/caricamento; non pubblicare mai hash obsoleti.
7. Compila la data di pubblicazione, ottieni l’approvazione esplicita del proprietario e pubblica. Verifica la pagina pubblica come visitatore senza accesso.

Questa procedura è un requisito per le future release, comprese quelle di soli sorgenti quando viene allegato uno ZIP sorgenti personalizzato. Non crea da sola release o installer.

## Verificare un download su Windows

PowerShell integrato in Windows può calcolare hash e controllare le firme. Esegui questi comandi in una cartella contenente il file scaricato:

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath '.\<nome-file>'
(Get-Item -LiteralPath '.\<nome-file>').Length
Get-AuthenticodeSignature -LiteralPath '.\<nome-file>' |
  Format-List Status, StatusMessage, SignerCertificate, TimeStamperCertificate
(Get-Item -LiteralPath '.\<nome-file>').VersionInfo |
  Format-List FileVersion, ProductVersion, CompanyName, ProductName
```

Confronta lo SHA-256 completo di 64 caratteri e la dimensione esatta in byte con il manifest; per l’hash esadecimale maiuscole e minuscole sono equivalenti. Per un file PE firmato, `Status` deve essere `Valid` e il certificato del firmatario deve corrispondere all’identità dichiarata nel manifest e nella documentazione di firma del progetto. Con Windows SDK installato, `signtool verify /pa /v <file>` esegue un controllo analogo.

Per verificare i sorgenti è preferibile clonare il commit con tag dal repository canonico:

```powershell
git clone <url-repository-canonico> iris-verify
Set-Location .\iris-verify
git checkout <tag>
git rev-parse HEAD
git status --porcelain
```

Il commit stampato deve coincidere con il manifest. Se è allegato uno ZIP sorgenti, confronta il suo SHA-256 con il manifest, estrailo in una cartella nuova e vuota e segui la [verifica della build](BUILD-VERIFICATION.it.md). Non compilare né eseguire file eseguibili sconosciuti dentro un profilo personale o una cartella di progetto esistente.

## Download sospetti e avvisi

- Microsoft Defender o SmartScreen possono avvisare per build locali non firmate. Non disattivare Defender, SmartScreen, UAC o il firewall per eseguire IRIS.
- Diffida di qualsiasi “setup IRIS” che chieda diritti di amministratore durante l’uso normale, disattivi strumenti di sicurezza, installi estensioni del browser o chieda chiavi API cloud prima dell’avvio. L’uso desktop normale di IRIS gira come utente standard; le azioni rischiose dell’applicazione richiedono approvazione nel processo main.
- Non inviare mai la cartella del profilo, chiavi API, configurazione Telegram, registri o screenshot a chi offre “assistenza” in privato.
- Se un download appare sospetto, mettilo in quarantena, non eseguirlo, annota URL e nome file e segnalalo in privato come descritto in [SECURITY.it.md](../SECURITY.it.md).
- Un hash dimostra solo che hai ottenuto gli stessi byte del manifest; non dimostra che il software sia privo di difetti o sicuro per ogni uso. IRIS non viene dichiarato sicuro al 100%.

## Documenti collegati

- [Politica di sicurezza](../SECURITY.it.md) e [vulnerabilità e limiti noti](KNOWN-VULNERABILITIES.it.md)
- [Build verificabili e provenienza delle release](BUILD-VERIFICATION.it.md)
- [Firma digitale Windows](CODE-SIGNING.it.md)
- [Procedura di pubblicazione](PUBLISH.it.md)
