# Kit per la community e la promozione

[English](PROMOTION.md)

**Your PC. Your AI. Your Rules.**

Questo kit raccoglie modi gratuiti e onesti per presentare IRIS 2.0 Personale alle community open source, di IA locale e Windows. Non richiede servizi a pagamento, pubblicità o interazioni artificiali. Gli account di terze parti non sono collegati al progetto: i testi qui sotto sono pronti per essere pubblicati dal manutentore o da qualsiasi collaboratore dal proprio account, quando lo desidera.

**Link ufficiali**

- Repository: https://github.com/fabydelia2-web/IRIS-2.0-Personale
- Release v3.2.0: https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/tag/v3.2.0
- Download installer (non firmato): https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/download/v3.2.0/IRIS-Setup.exe
- Discussioni: https://github.com/fabydelia2-web/IRIS-2.0-Personale/discussions
- Segnalazioni e primi contributi: https://github.com/fabydelia2-web/IRIS-2.0-Personale/issues
- Licenza: [MIT](../LICENSE) · Come contribuire: [CONTRIBUTING.it.md](../CONTRIBUTING.it.md) · Piano di sviluppo: [ROADMAP.it.md](../ROADMAP.it.md)

## Cosa è già pronto

- Repository pubblico, descrizione About, argomenti e badge nel README.
- Release `v3.2.0` con installer Windows non firmato `IRIS-Setup.exe`, `SHA256SUMS.txt`, `release-manifest.json` e sorgenti; la v3.1.1 resta di soli sorgenti.
- Modelli per segnalazioni e pull request, Codice di condotta, politica di sicurezza, segnalazioni private di vulnerabilità, etichette e Discussioni.
- Banner di anteprima social: [assets/social-preview.png](../assets/social-preview.png) · logo: [assets/iris.png](../assets/iris.png).
- Documentazione bilingue in inglese e italiano.

## Il pitch onesto in un paragrafo

IRIS 2.0 Personale è un assistente IA desktop local-first per Windows con memoria persistente, voce, fornitori Ollama e compatibili OpenAI/Gemini, strumenti desktop con approvazione, 17 ruoli agente, plugin e MCP. Ha interfaccia italiana e documentazione in inglese e italiano ed è distribuito con licenza MIT. La versione 3.2.0 offre un **installer Windows 10/11 x64 non firmato** che include l’app e il runtime Python, oltre alla possibilità di compilare dai sorgenti; l’app include una guida bilingue al primo avvio. È nato come progetto personale di una persona con strumenti IA ed è ora aperto a contributi, fork ed esperimenti.

## Testi pronti da pubblicare

### Show HN (Hacker News)

**Titolo:** Show HN: IRIS 2.0 Personale – open-source local-first AI assistant for Windows (Italian UI)

**Testo:**
Ciao HN. Ho creato IRIS 2.0 Personale, un assistente desktop per Windows che usa modelli Ollama locali o fornitori cloud, conserva memoria persistente, supporta la voce (Vosk/Piper/SAPI) e può agire sul PC tramite strumenti con approvazione. Include 17 ruoli agente, plugin, supporto MCP e una modalità di auto-sviluppo che lavora su una copia isolata.

È nato come progetto personale realizzato con strumenti IA a partire da IRIS AI v1.2.3 (MIT) ed è ora pubblico con licenza MIT. La versione 3.2.0 ha un installer Windows non firmato (nessun certificato di firma) con runtime Python incorporato e guida al primo avvio; i sorgenti restano disponibili per la compilazione. L’interfaccia è italiana; la documentazione è in inglese e italiano.

Cerco riscontri onesti su architettura, confini di sicurezza Windows e primo avvio. Limiti noti e voci di hardening aperte sono documentati nel repository. Non dichiaro che sia sicuro al 100% o finito.

Repo: https://github.com/fabydelia2-web/IRIS-2.0-Personale

### Reddit (r/LocalLLaMA, r/opensource, r/Windows o simili)

**Titolo:** Ho aperto il codice del mio assistente IA local-first per Windows (MIT, UI italiana, Ollama + cloud, voce, agenti)

**Testo:**
Ho pubblicato IRIS 2.0 Personale 3.2.0 con licenza MIT. È un assistente desktop per Windows con memoria persistente, routing locale Ollama/Qwen, fornitori compatibili OpenAI e Gemini, voce locale, strumenti desktop con approvazione, agenti, plugin e MCP.

Importante: l’installer Windows è **non firmato** (Windows può mostrare SmartScreen), i modelli non sono inclusi nel setup e l’interfaccia dell’app è in italiano. È una prima release pubblica di un manutentore singolo, realizzata con supporto IA, e apprezzo riscontri su installazione, sicurezza e usabilità. I limiti noti sono nelle note di rilascio e nei documenti di sicurezza.

Repo: https://github.com/fabydelia2-web/IRIS-2.0-Personale
Release: https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/tag/v3.2.0

### Scaletta per un articolo Dev.to / Hashnode

**Titolo:** Cosa ho imparato costruendo in pubblico un assistente IA local-first per Windows

1. Perché local-first, e perché la privacy è un problema di permessi, non solo di modello.
2. Architettura: processo main Electron, renderer in sandbox, archivio delle approvazioni, routing dei fornitori.
3. Memoria, voce e verifica desktop: cosa funziona e cosa resta difficile.
4. Limiti di sicurezza: plugin e MCP non sono sandbox del sistema operativo; l’autonomia totale cambia il profilo di rischio.
5. Prossimi passi: hardening IPC, installer firmato, prova su macchina pulita, accoglienza dei collaboratori.
6. Invito: prova l’installer o i sorgenti, apri una discussione, scegli un primo contributo.

Aggiungi l’immagine di anteprima social e collega repository e release.

### Mastodon / Bluesky

Ho pubblicato IRIS 2.0 Personale 3.2.0 con licenza MIT: un assistente IA local-first per Windows con memoria persistente, voce, routing Ollama/cloud, strumenti desktop con approvazione, agenti, plugin e MCP. UI italiana, documentazione inglese/italiana. C’è un installer Windows non firmato (SmartScreen può avvisare) e il primo avvio scarica su richiesta i modelli; manutentore singolo con strumenti IA. Riscontri e collaboratori benvenuti: https://github.com/fabydelia2-web/IRIS-2.0-Personale #opensource #localai #Windows #MIT

### LinkedIn

Dopo aver costruito IRIS 2.0 Personale come progetto personale con strumenti IA, ho pubblicato la versione 3.2.0 come repository open source con licenza MIT. È un assistente IA local-first per Windows con memoria persistente, routing di modelli locali e cloud, voce, strumenti desktop con approvazione, agenti, plugin e MCP. L’interfaccia è italiana e la documentazione è in inglese e italiano.

L’installer Windows è non firmato (SmartScreen può avvisare), i modelli si scaricano al primo avvio e il progetto cerca collaboratori, tester e riscontri onesti. Se lavori con IA locale, sicurezza Electron o automazione Windows, apprezzo una tua revisione.

https://github.com/fabydelia2-web/IRIS-2.0-Personale

## Canali e directory gratuiti

- GitHub: argomenti, Discussioni, primi contributi e pagina della release.
- Hacker News (Show HN), community Reddit, Lobsters e altre community di link.
- Dev.to, Hashnode, blog personali e newsletter.
- Mastodon, Bluesky, LinkedIn, X e altri account che controlli.
- Directory open source e liste curate gratuite (per esempio IA locale, Windows e privacy), dopo aver controllato le regole di ogni lista.
- Meetup open source locali, gruppi universitari e community di sviluppatori. Chiedi sempre permesso prima di pubblicare in un canale della community.

## Piano gratuito di quattro settimane

1. **Settimana 1 — Lancio sui canali del progetto.** Pubblica la release, fissa una discussione di presentazione del progetto, invita riscontri in inglese e italiano e condividi i testi Show HN/Reddit dal tuo account.
2. **Settimana 2 — Accoglienza dei collaboratori.** Etichetta piccoli compiti come `good first issue`, rispondi alle domande di installazione, migliora le guide dove le persone si bloccano e ringrazia i primi contributi.
3. **Settimana 3 — Storia tecnica.** Pubblica un breve articolo Dev.to o sul blog su una lezione concreta (modello di approvazione, memoria o voce locale) e collega il repository.
4. **Settimana 4 — Riscontro della community.** Riassumi segnalazioni e suggerimenti in una discussione pubblica, aggiorna il piano di sviluppo e pubblica una patch se serve.

## Regole etiche

- Sii onesto: l’installer 3.2.0 è non firmato e i modelli non sono inclusi. Non presentare mai una build locale o un fork come binario ufficiale.
- Dichiara che il progetto è stato realizzato da una persona con strumenti IA e che non viene dichiarato sicuro al 100%.
- Non acquistare pubblicità, follower, recensioni o interazioni. Non usare account falsi o manipolazione dei voti.
- Chiedi riscontri, prove e contributi; non fare pressione per ottenere stelle, donazioni o condivisioni.
- Rispetta regole, lingua e politiche di autopromozione di ogni community.
- Non pubblicare mai credenziali, profili personali, log o screenshot con dati privati.

## Materiali

- [Banner di anteprima social (1280×640)](../assets/social-preview.png)
- [Logo IRIS PNG](../assets/iris.png) · [SVG](../assets/iris.svg) · [ICO](../assets/iris.ico)
- [Note di rilascio](RELEASE.it.md) · [Distribuzioni ufficiali e verifica](DISTRIBUTION.it.md)
