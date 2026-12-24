# Come contribuire

[English](CONTRIBUTING.md)

**Your PC. Your AI. Your Rules.**

Grazie per far parte di IRIS. È un progetto libero e aperto, nato da un’idea personale con il supporto di strumenti IA e aperto a persone di tutto il mondo. Non devi chiedere permessi per studiare il codice, creare un fork, riscrivere parti importanti, sperimentare una nuova architettura o realizzare la tua versione. Porta le tue idee e sperimenta liberamente.

## Cosa puoi fare

- Studiare, modificare e migliorare IRIS.
- Creare fork e versioni personalizzate.
- Sperimentare nuove architetture, funzionalità e modelli IA.
- Riscrivere parti del codice, anche importanti.
- Proporre idee completamente nuove.
- Usare IA e strumenti automatici per contribuire.
- Condividere e distribuire le tue versioni con la licenza MIT.

Non devi aprire una segnalazione, chiedere a un manutentore o aspettare un’autorizzazione prima di iniziare. Issue e discussioni servono per scambiare idee, fare domande e trovare collaboratori quando vuoi, non sono un passaggio obbligatorio. Sono benvenuti contributi piccoli e grandi, sperimentali e non convenzionali. Anche altre persone possono partire dal tuo fork: fa parte della libertà dell’open source.

## Pull request e revisione

Il repository ufficiale rivede le pull request prima di integrarle. Serve a proteggere gli utenti e la qualità del progetto, non a limitare la libertà di sviluppare o pubblicare il tuo fork. Le pull request vengono valutate in base al loro effettivo miglioramento del progetto, non alla conformità con una visione rigida. I manutentori possono fare domande, proporre modifiche o prendersi del tempo per la revisione; il riscontro serve ad aiutare il contributo e le persone che usano IRIS.

## Requisiti essenziali

Manteniamo solo ciò che serve a proteggere utenti, collaboratori e progetto:

- **Sicurezza e privacy:** non raccogliere o esporre dati personali senza consenso. Mantieni intatto il modello di sicurezza desktop: l’interfaccia resta isolata e in sandbox, la navigazione resta limitata, i nuovi canali IPC usano la lista consentita e il controllo del mittente nel processo main, e le azioni rischiose continuano a chiedere autorizzazione. Segnala le vulnerabilità in privato tramite [SECURITY.it.md](SECURITY.it.md).
- **Licenza e crediti:** i contributi sono accettati con la [licenza MIT](LICENSE). Rispetta le licenze originali e di terzi e conserva gli avvisi di attribuzione (vedi [NOTICE.txt](NOTICE.txt) e [guida alle licenze](docs/LICENSES.it.md)). Non aggiungere codice o risorse che non puoi ridistribuire.
- **Niente malware o codice dannoso:** nessun payload nascosto, comportamento distruttivo o codice che aggiri il consenso dell’utente.
- **Test e controlli:** aggiungi o aggiorna i test quando cambia il comportamento. Esegui i controlli pertinenti per la tua modifica e descrivi cosa hai eseguito, cosa è passato e cosa non hai potuto provare. Non disattivare o alterare un test solo per nascondere un errore. Test e CI servono a trovare problemi, non a rendere difficile contribuire.
- **Rispetto:** segui il [Codice di condotta](CODE_OF_CONDUCT.it.md). Sii gentile, curioso e paziente; aiuta chi inizia e rispetta lingue e livelli di esperienza diversi.

## Per iniziare

1. Leggi la [guida tecnica](docs/DEVELOPMENT.it.md) e la [guida all’installazione](docs/INSTALL.it.md). Crea un fork di [github.com/fabydelia2-web/IRIS-2.0-Personale](https://github.com/fabydelia2-web/IRIS-2.0-Personale) e un ramo da `main`; anche fork ed esperimenti diretti sono benvenuti. Cerca i [primi contributi](https://github.com/fabydelia2-web/IRIS-2.0-Personale/labels/good%20first%20issue) o apri una discussione nelle [Discussioni](https://github.com/fabydelia2-web/IRIS-2.0-Personale/discussions).
2. Fai la tua modifica. Le modifiche piccole e mirate sono più facili da revisionare, ma lavori ambiziosi e sperimentali sono benvenuti. Apri una pull request in bozza o una segnalazione quando vuoi un primo riscontro, non come obbligo.
3. Su un profilo Windows temporaneo esegui `npm.cmd run build`, `npm.cmd test` e, quando possibile, `python scripts/check.py --voice --italiano`. Vedi la [guida tecnica](docs/DEVELOPMENT.it.md) per altri controlli. Usa dati sintetici e tieni chiavi, profili, log, modelli e binari fuori dai commit.
4. Aggiorna la documentazione in inglese e italiano quando la modifica riguarda utenti o collaboratori. Se non ti senti sicuro in entrambe le lingue, scrivi in quella che conosci e segnalalo; qualcuno può aiutarti con l’altra versione.
5. Apri una pull request con una breve descrizione di cosa è cambiato, perché e quali controlli hai eseguito. Indica con onestà errori e aree non provate. Per problemi di sicurezza usa il [canale privato](SECURITY.it.md).
