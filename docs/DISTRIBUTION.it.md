# Distribuzioni ufficiali, download e verifica

[English](DISTRIBUTION.md)

**Your PC. Your AI. Your Rules.**

**Stato attuale (3.2.0):** pubblicata il 24 dicembre 2026 sul [repository GitHub canonico](https://github.com/fabydelia2-web/IRIS-2.0-Personale) ([release v3.2.0](https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/tag/v3.2.0)). La release 3.2.0 pubblica l’installer ufficiale **non firmato** `IRIS-Setup.exe`, `SHA256SUMS.txt`, `release-manifest.json` e l’archivio sorgenti generato da GitHub. La release precedente [v3.1.1](https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/tag/v3.1.1) resta di soli sorgenti. I pesi dei modelli IA non sono inclusi nell’installer. Vedi [installazione](INSTALL.it.md) e [note di rilascio](RELEASE.it.md).

## Canali ufficiali

L’unico canale ufficiale di distribuzione è la **pagina GitHub Releases del repository canonico di IRIS 2.0 Personale**, insieme ai tag e ai commit Git di quel repository.

- Repository canonico: [github.com/fabydelia2-web/IRIS-2.0-Personale](https://github.com/fabydelia2-web/IRIS-2.0-Personale).
- Release ufficiale corrente: https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/tag/v3.2.0
- Download diretto dell’installer: https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/download/v3.2.0/IRIS-Setup.exe
- Checksum: https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/download/v3.2.0/SHA256SUMS.txt
- Manifest: https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/download/v3.2.0/release-manifest.json

Una release è ufficiale solo se compare in quella pagina Releases, è costruita dal tag e dal commit indicati nel manifest ed è accompagnata dai file elencati nel manifest. Nessun sito web, mirror, store, account social, canale di messaggistica o servizio di download di terzi è ufficiale, salvo elenco esplicito del manutentore nel repository canonico. Gli archivi automatici “Source code” di GitHub sono generati dal tag della release; un archivio sorgenti aggiuntivo allegato dal progetto deve avere dimensione in byte e SHA-256 propri nel manifest.

## Come riconoscere una release ufficiale

Controlla tutti i punti applicabili prima di eseguire un file:

1. **Origine:** il link di download parte dalla pagina Releases del repository canonico, non da mirror, link accorciati, messaggi, annunci di ricerca o pagine di terzi.
2. **Versione e tag:** tag, versione nelle note di rilascio, `package.json`, versione dell’applicazione (`3.2.0.0`) e metadati del file Windows coincidono.
3. **Commit:** manifest e note indicano il commit Git esatto; il tag punta a quel commit.
4. **Manifest:** ogni file scaricato compare in `release-manifest.json` e/o `SHA256SUMS.txt` con nome esatto, dimensione in byte e SHA-256.
5. **Integrità:** lo SHA-256 del file effettivamente scaricato coincide con il manifest. Ricalcolalo; non fidarti di un hash mostrato solo in uno screenshot, video o messaggio.
6. **Firma:** per la 3.2.0 l’installer è **non firmato** (`unsigned`): Windows Authenticode restituisce `NotSigned`. Non esiste un firmatario da verificare; verifica hash, origine, dimensione e versione. Vedi [firma digitale](CODE-SIGNING.it.md).
7. **Stato della release:** se una release è draft, pre-release o non verificata, considerala non approvata per l’uso generale.

Una build creata da un utente o da un membro della community a partire dai sorgenti MIT è legittima, ma è una **build locale o indipendente**, non un binario ufficiale di release.

## Fork e versioni della community

La [licenza MIT](../LICENSE) permette a chiunque di studiare, modificare, creare fork, riscrivere e distribuire IRIS, comprese versioni personalizzate o sperimentali, conservando gli avvisi di copyright e licenza. Non serve il permesso del manutentore per iniziare.

- Un fork o una build modificata deve dichiararsi chiaramente **indipendente / non ufficiale**. Non deve presentarsi come release ufficiale di IRIS né suggerire approvazione dei manutentori senza una dichiarazione esplicita di questi ultimi.
- Un fork dovrebbe pubblicare la propria revisione sorgente, le modifiche, gli avvisi di licenza, le istruzioni di compilazione e gli hash SHA-256, e dichiarare la propria politica di sicurezza e assistenza.
- I fork possono mantenere la licenza e le attribuzioni richieste dalla MIT, ma i manutentori del repository ufficiale non sono responsabili del loro codice, binari o supporto.
- Un file chiamato “IRIS” o con la stessa icona non è necessariamente ufficiale. Verifica proprietario del repository, pagina Releases, commit e manifest.
- Se qualcuno presenta una build non ufficiale come ufficiale, non eseguirla; segnala la pagina ingannevole alla piattaforma che la ospita e, se utile, al manutentore in privato.

## Versioni obsolete, modificate o non verificate

| Segnale | Cosa può significare | Cosa fare |
| --- | --- | --- |
| Versione più vecchia dell’ultima release approvata | Build obsoleta senza correzioni | Usa l’ultima release approvata o compila i sorgenti attuali |
| File non elencato nel manifest | Allegato non ufficiale o modificato | Non considerarlo ufficiale; verifica l’origine |
| SHA-256 diverso | Download corrotto, sostituito o modificato | Eliminalo e scarica di nuovo solo dalla pagina ufficiale |
| Metadati di versione diversi dalla release | File mescolati o ricostruiti | Non eseguirlo; segnala la fonte |
| “Editore sconosciuto” o firma non valida | Build non firmata (attesa per la 3.2.0), auto-firmata o manomessa | Verifica hash e origine; non disattivare le protezioni Windows |
| Tag che non punta al commit dichiarato | Provenienza sorgente incerta | Non fidarti; chiedi al manutentore in un canale non pubblico per la sicurezza |
| Vecchio EXE/ZIP locale da una cartella di sviluppo | Artefatto obsoleto | Non distribuirlo né trattarlo come allegato di release |
| Archivio protetto da password o istruzioni per disattivare Defender/UAC | Schema di distribuzione sospetto | Non aprirlo; eliminalo e segnalalo |
| Download da mirror, chat, URL accorciato o sito di “crack” | Origine ignota o build modificata | Non usarlo; scarica solo dalla pagina Releases canonica |

Un membro della community può pubblicare legalmente una build modificata con licenza MIT, ma resta una build indipendente. Diventa ingannevole solo se viene presentata come ufficiale o nasconde le differenze.

## Integrità e manifest della release

La release 3.2.0 pubblica `release-manifest.json` e `SHA256SUMS.txt` generati sui **file finali effettivamente allegati**. `SHA256SUMS.txt` contiene una riga per file:

```text
<sha256-di-64-caratteri-hex>  IRIS-Setup.exe
```

Il manifest riporta schema, progetto, versione, tag, commit, date UTC di build/pubblicazione, provenienza/workflow, ambiente di build, digest del lockfile e di `requirements-runtime.txt`, audit npm, changelog, elenco allegati con `filename`, `type`, `bytes`, `sha256`, `signed`, stato `signer: unsigned` e `official: true` per la build pubblicata dal repository canonico. Se in futuro l’installer sarà firmato, la firma dovrà essere applicata prima di calcolare gli hash e il manifest dovrà riportare il soggetto del certificato.

## Verificare un download su Windows

PowerShell integrato in Windows può calcolare hash e controllare le firme. Esegui questi comandi in una cartella contenente il file scaricato:

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath '.\IRIS-Setup.exe'
(Get-Item -LiteralPath '.\IRIS-Setup.exe').Length
Get-AuthenticodeSignature -LiteralPath '.\IRIS-Setup.exe' |
  Format-List Status, StatusMessage, SignerCertificate, TimeStamperCertificate
(Get-Item -LiteralPath '.\IRIS-Setup.exe').VersionInfo |
  Format-List FileVersion, ProductVersion, CompanyName, ProductName
```

Confronta lo SHA-256 completo di 64 caratteri e la dimensione esatta in byte con `SHA256SUMS.txt` e `release-manifest.json`; per l’hash esadecimale maiuscole e minuscole sono equivalenti. Per la 3.2.0 `Status` è `NotSigned` e `FileVersion` dell’installer è `3.2.0.0`: è atteso perché l’installer è pubblicato senza certificato. Non disattivare Defender, SmartScreen o UAC. Se `Status` fosse un valore diverso da `NotSigned` o da `Valid` con firmatario dichiarato, fermati e segnala il file.

Per verificare i sorgenti clona il commit con tag dal repository canonico:

```powershell
git clone https://github.com/fabydelia2-web/IRIS-2.0-Personale.git iris-verify
Set-Location .\iris-verify
git checkout v3.2.0
git rev-parse HEAD
git status --porcelain
```

Il commit stampato deve coincidere con `commit` in `release-manifest.json`. Per ricostruire e confrontare l’installer segui [build verificabili](BUILD-VERIFICATION.it.md); la riproducibilità byte per byte non è garantita.

## Download sospetti e avvisi

- Microsoft Defender o SmartScreen possono avvisare per l’installer non firmato e per build locali. Non disattivare Defender, SmartScreen, UAC o il firewall per eseguire IRIS.
- Diffida di qualsiasi “setup IRIS” che chieda diritti di amministratore durante l’uso normale, disattivi strumenti di sicurezza, installi estensioni del browser o chieda chiavi API cloud prima dell’avvio. L’installer 3.2.0 è per utente e non richiede privilegi di amministratore; l’uso normale di IRIS gira come utente standard.
- Non inviare mai la cartella del profilo, chiavi API, configurazione Telegram, registri o screenshot a chi offre “assistenza” in privato.
- Se un download appare sospetto, mettilo in quarantena, non eseguirlo, annota URL e nome file e segnalalo in privato come descritto in [SECURITY.it.md](../SECURITY.it.md).
- Un hash dimostra solo che hai ottenuto gli stessi byte del manifest; non dimostra che il software sia privo di difetti o sicuro per ogni uso. IRIS non viene dichiarato sicuro al 100%.

## Documenti collegati

- [Politica di sicurezza](../SECURITY.it.md) e [vulnerabilità e limiti noti](KNOWN-VULNERABILITIES.it.md)
- [Installazione](INSTALL.it.md)
- [Note di rilascio](RELEASE.it.md)
- [Build verificabili e provenienza delle release](BUILD-VERIFICATION.it.md)
- [Firma digitale Windows](CODE-SIGNING.it.md)
- [Procedura di pubblicazione](PUBLISH.it.md)
