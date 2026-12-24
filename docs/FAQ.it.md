# Domande frequenti

[English](FAQ.md)

### Esiste un installer o un download?

Per la 3.1.1 non sono disponibili installer, binari firmati o eseguibili ufficiali. La [release dei sorgenti v3.1.1](https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/tag/v3.1.1) pubblica archivio sorgenti, `release-manifest.json` e `SHA256SUMS.txt`. Compila dai sorgenti con la [guida](INSTALL.it.md). Eseguibili locali o vecchi ZIP non verificati non sono allegati di release. Sono ufficiali solo i file nella pagina Releases del repository canonico con manifest corrispondente; vedi [distribuzioni ufficiali e verifica download](DISTRIBUTION.it.md).

### Come riconosco una build ufficiale?

Controlla proprietario del repository, pagina Releases, tag/commit, versione, manifest di release e SHA-256 del file scaricato; se firmata, verifica l’identità del firmatario Authenticode. Fork e build modificate sono indipendenti e devono dichiararsi non ufficiali. Per la 3.1.1 la release ufficiale è di soli sorgenti; non esiste alcun binario ufficiale. Vedi [distribuzioni ufficiali](DISTRIBUTION.it.md).

### Perché Windows mostra un avviso per una build locale?

Un eseguibile compilato localmente non ha un certificato di firma affidabile, quindi Windows può mostrare “editore sconosciuto” o avvisi SmartScreen. È atteso; non disattivare Defender, SmartScreen o UAC. Verifica sorgente/hash e vedi [firma digitale](CODE-SIGNING.it.md).

### IRIS è sicuro al 100%?

No. Nessun software lo è. Consulta la [politica di sicurezza](../SECURITY.it.md), i [problemi di sicurezza noti](KNOWN-VULNERABILITIES.it.md) e la [guida alla privacy](PRIVACY.it.md), mantieni attive le approvazioni e verifica i download.

### Quale licenza si applica?

Il progetto è distribuito con [licenza MIT](../LICENSE); le parti derivate conservano l’avviso MIT originale di IRIS AI v1.2.3 in [LICENSE-IRIS.txt](../LICENSE-IRIS.txt). Gli avvisi di terzi sono in [NOTICE.txt](../NOTICE.txt) e [docs/LICENSES.it.md](LICENSES.it.md).

### Posso creare un fork di IRIS o pubblicare la mia versione?

Sì. La [licenza MIT](../LICENSE) ti consente di studiare, modificare, creare fork, riscrivere e distribuire il progetto, comprese versioni personalizzate o sperimentali, purché conservi gli avvisi di copyright e licenza. Non serve il permesso del manutentore per iniziare. Le pull request per il repository ufficiale vengono riviste prima dell’integrazione; vedi [Come contribuire](../CONTRIBUTING.it.md).

### Posso usare l’inglese?

L’interfaccia è italiana. La lingua delle risposte dipende dal modello. Per la voce contano le risorse linguistiche installate. Documentazione e segnalazioni sono benvenute in inglese e italiano.

### Devo pagare o condividere una chiave?

Partecipare e usare il progetto è gratuito. I fornitori cloud possono applicare quote o costi. Non condividere mai chiavi in issue o PR. Un modello locale tramite Ollama è un’alternativa.

### Perché non vedo modelli?

Controlla servizio, indirizzo e selezione del modello esistente in **Motori e API**. Per un servizio cloud verifica in privato quota e chiave. Prova il testo prima di diagnosticare l’audio.

### Chi ha realizzato IRIS?

Una persona ha costruito IRIS 2.0 Personale con supporto di strumenti IA, partendo dal progetto accreditato IRIS AI v1.2.3. Non esiste un’azienda o un team alle spalle; i contributi della community sono benvenuti.

### Un’azione sul desktop è riuscita?

Controlla la finestra o il file prima di riprovare. Alcuni programmi mostrano la finestra in ritardo e la verifica della digitazione varia per app (Blocco note è verificato nei controlli attuali). In caso di azioni inattese interrompi la sessione e segui le [indicazioni di sicurezza](../SECURITY.it.md).

### Dove trovo i limiti noti?

Leggi le [note di rilascio](RELEASE.it.md) e i limiti riassunti in [SECURITY.it.md](../SECURITY.it.md). I componenti vocali/modello opzionali vanno forniti localmente e quasi tutte le verifiche live/provider richiedono credenziali e rete proprie.
