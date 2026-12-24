# Domande frequenti

[English](FAQ.md)

### Esiste un installer o un download?

Sì. Per la versione **3.2.0** scarica **[IRIS-Setup.exe](https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/download/v3.2.0/IRIS-Setup.exe)** dalla [pagina release v3.2.0](https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/tag/v3.2.0). È un installer Windows 10/11 x64 che include l’app e il runtime Python necessario: non servono Node.js, Python, Git o terminale. Verifica sempre dimensione e SHA-256 con `SHA256SUMS.txt` e le istruzioni in [distribuzioni ufficiali e verifica download](DISTRIBUTION.it.md). La release precedente v3.1.1 resta di soli sorgenti; per compilare dai sorgenti vedi [installazione](INSTALL.it.md).

### Come riconosco una build ufficiale?

Controlla proprietario del repository, pagina Releases, tag/commit, versione, manifest di release (`release-manifest.json`) e SHA-256 del file scaricato. Per la 3.2.0 l’installer è **non firmato**: Windows mostrerà `NotSigned`/“editore sconosciuto” ed è atteso. Fork e build modificate sono indipendenti e devono dichiararsi non ufficiali. Sono ufficiali solo i file nella pagina Releases del repository canonico; vedi [distribuzioni ufficiali](DISTRIBUTION.it.md).

### Perché Windows mostra un avviso per l’installer o una build locale?

Un eseguibile senza un certificato di firma del codice affidabile mostra “editore sconosciuto” e può attivare SmartScreen. L’installer 3.2.0 è pubblicato senza certificato (nessun acquisto è stato effettuato). È atteso; non disattivare Defender, SmartScreen o UAC. Verifica l’hash SHA-256, la dimensione e l’origine dalla pagina Releases canonica e vedi [firma digitale](CODE-SIGNING.it.md).

### Posso aggiornare o disinstallare senza perdere i dati?

Sì. Esegui il nuovo `IRIS-Setup.exe` sopra la versione installata: i file dell’app vengono sostituiti e `%APPDATA%\IRIS 2.0 Personale` (memoria, note, configurazione, chiavi protette, preferenze) resta intatto, così come i modelli vocali e le voci scaricati. Il disinstallatore rimuove app, collegamenti e registro di Windows ma non elimina il profilo dati. Non esiste un aggiornamento automatico in background: scarica le nuove versioni dalla pagina Releases. Vedi [installazione](INSTALL.it.md).

### Cosa serve per il primo avvio e quali modelli vengono scaricati?

La guida al primo avvio (italiano/inglese) mostra CPU, RAM e GPU e propone download opzionali: modelli vocali Vosk italiano e inglese (Apache-2.0, circa 50 e 41 MB, con verifica SHA-256) e voce Piper Paola (circa 64 MB). Ollama non è incluso; se è già installato, la guida può scaricare un modello gratuito Qwen2.5 (`qwen2.5:1.5b`, `3b` o `7b`). Nessun modello a pagamento o con licenza incompatibile viene scaricato. I pesi non sono inclusi nel setup: per questi download serve Internet. Puoi saltare la guida e configurare tutto più tardi.

### IRIS è sicuro al 100%?

No. Nessun software lo è. Consulta la [politica di sicurezza](../SECURITY.it.md), i [problemi di sicurezza noti](KNOWN-VULNERABILITIES.it.md) e la [guida alla privacy](PRIVACY.it.md), mantieni attive le approvazioni e verifica i download.

### Quale licenza si applica?

Il progetto è distribuito con [licenza MIT](../LICENSE); le parti derivate conservano l’avviso MIT originale di IRIS AI v1.2.3 in [LICENSE-IRIS.txt](../LICENSE-IRIS.txt). Gli avvisi di terzi sono in [NOTICE.txt](../NOTICE.txt) e [docs/LICENSES.it.md](LICENSES.it.md).

### Posso creare un fork di IRIS o pubblicare la mia versione?

Sì. La [licenza MIT](../LICENSE) ti consente di studiare, modificare, creare fork, riscrivere e distribuire il progetto, comprese versioni personalizzate o sperimentali, purché conservi gli avvisi di copyright e licenza. Non serve il permesso del manutentore per iniziare. Le pull request per il repository ufficiale vengono riviste prima dell’integrazione; vedi [Come contribuire](../CONTRIBUTING.it.md).

### Posso usare l’inglese?

L’installer e la guida al primo avvio permettono di scegliere italiano o inglese; l’interfaccia dell’app è italiana. La lingua delle risposte dipende dal modello. Per la voce contano le risorse linguistiche installate (Vosk e voce Piper). Documentazione e segnalazioni sono benvenute in inglese e italiano.

### Devo pagare o condividere una chiave?

Partecipare e usare il progetto è gratuito. I fornitori cloud possono applicare quote o costi. Non condividere mai chiavi in issue o PR. Un modello locale tramite Ollama è un’alternativa.

### Perché non vedo modelli?

Controlla servizio, indirizzo e selezione del modello esistente in **Motori e API**. Per un servizio cloud verifica in privato quota e chiave. Prova il testo prima di diagnosticare l’audio.

### Chi ha realizzato IRIS?

Una persona ha costruito IRIS 2.0 Personale con supporto di strumenti IA, partendo dal progetto accreditato IRIS AI v1.2.3. Non esiste un’azienda o un team alle spalle; i contributi della community sono benvenuti.

### Un’azione sul desktop è riuscita?

Controlla la finestra o il file prima di riprovare. Alcuni programmi mostrano la finestra in ritardo e la verifica della digitazione varia per app (Blocco note è verificato nei controlli attuali). In caso di azioni inattese interrompi la sessione e segui le [indicazioni di sicurezza](../SECURITY.it.md).

### Dove trovo i limiti noti?

Leggi le [note di rilascio](RELEASE.it.md), i [problemi di sicurezza noti](KNOWN-VULNERABILITIES.it.md) e i limiti riassunti in [SECURITY.it.md](../SECURITY.it.md). L’installer 3.2.0 è non firmato e non esiste ancora un aggiornamento automatico; i componenti vocali/modello opzionali richiedono rete o configurazione locale, e quasi tutte le verifiche live/provider richiedono credenziali proprie.
