# Come contribuire

[English](CONTRIBUTING.md)

Partecipare è gratuito, in italiano o inglese. I contributi sono accettati con la [licenza MIT](LICENSE). Inizia da un’istruzione poco chiara, un errore riproducibile o un’attività `good first issue`; anche traduzioni, test e documentazione sono preziosi. Per modifiche ampie apri prima una segnalazione per discuterle.

1. Leggi le [regole di condotta](CODE_OF_CONDUCT.it.md) e la [guida tecnica](docs/DEVELOPMENT.it.md). Crea un fork del repository e un ramo dedicato da `main`.

2. Mantieni le modifiche piccole e verificabili. Aggiungi test di regressione per il comportamento, conserva il modello di permessi e autorizzazioni e aggiorna entrambe le lingue dei documenti interessati. Non indebolire `contextIsolation`, `sandbox`, `webSecurity` o la lista consentita del preload.

3. Esegui i controlli pertinenti su un profilo Windows temporaneo: `npm.cmd run build`, `npm.cmd test` e, quando possibile, `python scripts/check.py --voice --italiano`. Non modificare un test solo per farlo passare.

4. Controlla `git diff --cached`. Escludi dati personali, log, modelli, chiavi e binari. Documenta origini e licenze di terzi. Apri una pull request indicando controlli eseguiti, errori e aree non provate. Per problemi di sicurezza usa il [canale privato](SECURITY.it.md).
