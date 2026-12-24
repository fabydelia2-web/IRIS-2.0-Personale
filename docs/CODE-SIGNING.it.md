# Firma digitale Windows: requisiti, processo e protezione delle chiavi

[English](CODE-SIGNING.md)

**Stato attuale (3.2.0):** IRIS **non ha alcun certificato di firma del codice**. L’installer ufficiale `IRIS-Setup.exe` della release 3.2.0 e l’eseguibile dell’app sono pubblicati **non firmati** (`NotSigned`); il repository pubblico non conteneva in precedenza binari ufficiali. Nulla in questo documento è una firma o un acquisto; è un’analisi tecnica per un futuro processo di release firmato. Nessun certificato è stato acquistato, generato o simulato.

## Cosa dimostra e cosa non dimostra la firma

Windows Authenticode firma un file PE (`.exe`, `.dll`, `.msi` e simili) con un certificato e un digest crittografico. Una firma valida con catena affidabile e marca temporale aiuta gli utenti a verificare:

- quale identità di editore ha firmato il file;
- che il file non è stato modificato dopo la firma;
- che la firma esisteva mentre il certificato era valido.

Non dimostra **che il software sia privo di vulnerabilità o difetti o sicuro per ogni uso**. Una firma valida dice solo chi ha firmato quei byte. Reputazione SmartScreen, storico dell’editore e segnalazioni degli utenti sono segnali separati. IRIS non viene dichiarato sicuro al 100%.

Per una release non firmata (come la 3.2.0) gli utenti si basano su commit Git, tag, manifest di release e hash SHA-256. La firma del codice è fortemente consigliata per le future release binarie, così gli utenti possono distinguere l’editore ufficiale da una ricompilazione arbitraria.

## Opzioni di certificato

Un certificato di firma del codice deve includere l’estensione **Code Signing** e una chiave privata protetta da hardware o servizio gestito. La validazione dell’identità dipende dall’autorità di certificazione e dal fatto che il richiedente sia una persona o un’organizzazione.

| Opzione | Cosa è | Vantaggi | Considerazioni |
| --- | --- | --- | --- |
| **Firma codice OV** | Certificato con validazione organizzazione/persona, chiave privata su token hardware/HSM o cloud HSM | Opzione consolidata; identità dell’editore verificata da una CA | Abbonamento annuale; reputazione SmartScreen si costruisce nel tempo; token hardware o chiave cloud aggiungono lavoro operativo |
| **Firma codice EV** | Certificato a validazione estesa con controlli identità più severi | Validazione identità più forte; può aiutare la reputazione prima | Costo più alto; serve token/cloud per la chiave; la reputazione non è comunque garantita automaticamente |
| **Firma gestita da cloud** (per esempio Microsoft Azure Trusted Signing o servizio di firma cloud di una CA) | Certificato a breve durata e API di firma gestite dal fornitore | La chiave privata non lascia il servizio; adatta alla CI via OIDC; niente token USB nella macchina di build | Abbonamento mensile; requisiti di idoneità, paese e identità da verificare con il fornitore prima dell’acquisto |
| **Certificato auto-firmato** | Certificato generato localmente | Gratuito; utile per provare i comandi di firma | Non affidabile per gli utenti Windows; non adatto a release ufficiali pubbliche; non presentarlo mai come firma ufficiale |

Non acquistare alcun certificato finché il proprietario non lo autorizza e non verifica requisiti, idoneità, prezzo e documenti d’identità con la CA o il fornitore cloud.

### Cosa serve prima di firmare

- Un certificato rilasciato al proprietario del progetto o all’entità legale, con identità verificata e chiave privata non esportabile da token hardware/HSM/servizio cloud.
- Windows SDK con `signtool.exe` oppure lo strumento/API di firma del fornitore.
- Un URL di servizio di marca temporale fornito dalla CA/fornitore con RFC 3161.
- Un’identità di editore documentata (nome legale o organizzazione) da mostrare nel manifest e nella guida di verifica.
- Un processo di release protetto: la firma avviene solo su build di release approvate, non su pull request o build di sviluppo ordinarie.

## Processo di firma

Firma i binari finali **prima** di creare gli archivi ZIP o calcolare gli hash di release, perché la firma modifica i byte PE.

1. Compila da un checkout pulito del tag di release ed esegui i test richiesti.
2. Individua tutti i file PE distribuiti dal progetto: eseguibile principale, eventuale installer/disinstaller e altri eseguibili controllati dal progetto. I file di runtime di terzi mantengono le proprie firme; non rifirmarli senza un motivo documentato.
3. Firma con SHA-256 e marca temporale. Con token hardware/HSM e Windows SDK il comando è simile a:

   ```powershell
   signtool sign /fd SHA256 /tr "<url-marca-temporale-RFC3161>" /td SHA256 /sha1 <thumbprint-certificato> ".\IRIS 2.0 Personale.exe"
   ```

   Con un servizio di firma cloud usa il CLI/API ufficiale o la GitHub Action del fornitore e autenticazione a breve durata; la chiave privata resta nel servizio.
4. Se esiste un installer, firma prima l’eseguibile dell’app e poi l’installer (se l’installer lo incorpora, segui l’ordine documentato dallo strumento). Non modificare un PE firmato in seguito.
5. Crea gli archivi dopo la firma, poi calcola dimensione in byte e SHA-256 sui file finali.
6. Pubblica nel `release-manifest.json` e nelle note di rilascio soggetto del firmatario ed eventualmente thumbprint, marca temporale e stato della firma.

Facoltativamente firma il manifest o `SHA256SUMS.txt` con una firma staccata (o inseriscilo nei metadati del tag) così l’integrità è legata alla release. Un manifest firmato dipende comunque dalla protezione della stessa chiave; non sostituisce i controlli di accesso al repository.

## Verificare una firma

Su Windows PowerShell:

```powershell
$file = '.\IRIS 2.0 Personale.exe'
Get-AuthenticodeSignature -LiteralPath $file |
  Format-List Status, StatusMessage, SignerCertificate, TimeStamperCertificate
(Get-Item -LiteralPath $file).VersionInfo |
  Format-List FileVersion, ProductVersion, CompanyName, ProductName
Get-FileHash -Algorithm SHA256 -LiteralPath $file
```

Cosa controllare:

- `Status` è `Valid` (non `NotSigned`, `HashMismatch`, `UnknownError` o `NotTrusted`);
- `SignerCertificate.Subject` corrisponde all’editore dichiarato nel manifest ufficiale;
- è presente un certificato di marca temporale e la firma usa SHA-256;
- SHA-256 e dimensione in byte coincidono con il manifest;
- i metadati di versione coincidono con versione e tag della release.

Con Windows SDK installato:

```powershell
signtool verify /pa /v ".\IRIS 2.0 Personale.exe"
```

Gli utenti non devono disattivare SmartScreen, Defender o UAC per aggirare un avviso. Se un file è non firmato o ha un firmatario inatteso, fermati e verificalo con le [distribuzioni ufficiali](DISTRIBUTION.it.md). Le build ufficiali non firmate dai sorgenti restano possibili, ma devono essere chiaramente indicate come non firmate e verificate tramite commit/hash.

## Proteggere la chiave privata e le credenziali di release

La chiave privata è l’identità di firma del progetto. Se trapela, un attaccante può firmare file che sembrano provenire dal progetto.

- Non inserire mai `.pfx`, `.pem`, chiavi private, password di certificati, token API o segreti di firma in Git, issue, pull request, log o chat. Non incollare segreti in uno strumento IA.
- Preferisci un servizio di firma gestito con OIDC/credenziali a breve durata, oppure token hardware/HSM con chiave non esportabile.
- In GitHub Actions:
  - non esporre segreti di firma a workflow attivati da pull request da fork;
  - usa un environment protetto (per esempio `release`) con approvazione manuale obbligatoria e branch/tag ristretti;
  - usa `permissions` minimi e blocca le action a SHA completi;
  - tieni la firma di release in un job/workflow separato dai normali controlli delle pull request;
  - non stampare segreti né attivare log diagnostici che possano rivelare token.
- Proteggi tag e permessi di release; limita chi può fare push di tag o pubblicare release.
- Prevedi revoca e recupero: se chiave o account vengono compromessi, revoca il certificato presso CA/servizio cloud, pubblica un avviso di sicurezza, rimuovi gli allegati coinvolti e firma una nuova release verificata.
- Se usi un token fisico, conservalo in sicurezza e definisci un piano di recupero per un progetto con un solo manutentore; un token smarrito può ritardare la firma ma non deve portare a usare copie non protette della chiave.
- Controlla i log di firma e le modifiche alle release; ruota le credenziali quando cambiano gli accessi.

## Costi e percorso consigliato

I costi sono solo indicativi, variano per CA, paese, tipo di identità, durata dell’abbonamento e tasse, e vanno verificati con i fornitori prima di qualsiasi acquisto:

| Percorso | Costo indicativo | Note |
| --- | --- | --- |
| Release non firmata (sorgenti o installer 3.2.0) | 0 € per la firma | Gli utenti verificano commit e hash; nessuna firma dell’editore; Windows può avvisare con SmartScreen |
| Certificato auto-firmato | 0 € | Non affidabile pubblicamente; solo sviluppo/test |
| Certificato OV | Generalmente centinaia di euro all’anno | Più eventuali costi di token hardware/cloud HSM; serve validazione identità |
| Certificato EV | Generalmente più di OV, spesso diverse centinaia di euro all’anno | Validazione e protezione chiave più rigorose; benefici di reputazione non garantiti |
| Firma gestita da cloud | Generalmente decine di euro/dollari al mese più eventuali costi di utilizzo/validazione | Verifica idoneità per persona o organizzazione in Italia/nel tuo paese; comoda per la CI |
| Marca temporale | Di solito inclusa/gratuita presso il fornitore di firma | Necessaria per mantenere verificabili le firme dopo la scadenza del certificato |
| GitHub Actions | Runner standard gratuiti per repository pubblici; per repository privati minuti inclusi o eccedenza a pagamento | Le build di release devono girare su runner puliti con environment protetto |

**Consiglio per un singolo manutentore:**

1. La release 3.2.0 è pubblicata esplicitamente come **non firmata** (`unsigned`), con manifest, checksum, verifica del commit e avviso SmartScreen documentato. Chi la distribuisce o la segnala deve dichiararne lo stato non firmato.
2. Prima di una futura release firmata scegli un servizio di firma gestito se il proprietario/l’identità è idoneo e preferisci la firma in CI; altrimenti ottieni un certificato OV con protezione hardware/HSM (EV facoltativo in base a costo/beneficio). Nessun acquisto è stato effettuato per la 3.2.0.
3. Integra la firma nel workflow di release protetto della [verifica della build](BUILD-VERIFICATION.it.md), firma prima l’eseguibile app e poi l’installer, aggiungi l’identità del firmatario al manifest e insegna agli utenti il comando di verifica sopra.
4. Pubblica sempre lo stato esatto della firma: `signed` con soggetto e marca temporale, oppure `unsigned`. Non descrivere mai un file di test/auto-firmato come firmato per gli utenti.
