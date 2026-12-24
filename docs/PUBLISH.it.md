# Procedura di pubblicazione

[English](PUBLISH.md)

**Stato attuale:** repository pubblico [github.com/fabydelia2-web/IRIS-2.0-Personale](https://github.com/fabydelia2-web/IRIS-2.0-Personale) con la release [v3.2.0](https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/tag/v3.2.0) (installer ufficiale non firmato `IRIS-Setup.exe`, `SHA256SUMS.txt`, `release-manifest.json` e sorgenti) e la precedente release di soli sorgenti [v3.1.1](https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/tag/v3.1.1) invariata. La cronologia tecnica privata è stata archiviata separatamente e non fa parte del repository pubblico. La pubblicazione è stata autorizzata esplicitamente dal proprietario; mantieni la checklist seguente per future release e modifiche alle impostazioni. Regole di distribuzione, campi del manifest e passaggi di verifica sono definiti in [distribuzioni ufficiali](DISTRIBUTION.it.md) e [build verificabili](BUILD-VERIFICATION.it.md); i requisiti di firma sono in [firma digitale](CODE-SIGNING.it.md).

1. **Fissa revisione e autorità.** Conferma la [verifica licenze](LICENSES.it.md): titolarità di modifiche personali, grafica e documentazione, approvazione del credito collettivo in [LICENSE](../LICENSE) e di [NOTICE](../NOTICE.txt). Controlla commit esatto e identità dell’autore. Tieni fuori dall’albero pubblico registri tecnici privati, profili personali, modelli, log e vecchi binari; questa copia li esclude.

2. **Verifica l’albero pubblico.** Esigi `git status --porcelain` vuoto e registra `git rev-parse HEAD`. Esegui `python .github/check.py`, `npm.cmd ci`, `npm.cmd audit --audit-level=moderate`, `node node_modules/electron/install.js`, `npm.cmd run build`, `npm.cmd test` e le verifiche E2E pertinenti dalla [guida tecnica](DEVELOPMENT.it.md). La CI deve passare sul commit `main` pubblico esatto. Una scansione per schemi è una barriera, non un audit di sicurezza completo.

3. **Impostazioni repository GitHub.** Solo con autorizzazione crea un repository vuoto e invia `main` (non sovrascrivere né inviare alla cieca a un remoto privato esistente). Registra l’URL del repository canonico scelto in README e [distribuzioni ufficiali](DISTRIBUTION.it.md) prima della prima release. Descrizione suggerita per About:

   > **Your PC. Your AI. Your Rules.** — IRIS 2.0 Personale: local-first Windows AI assistant with persistent memory, voice, Ollama/cloud providers, approved desktop tools, agents, plugins and MCP. Italian UI; English/Italian docs; MIT license.

   Topic suggeriti: `ai-assistant`, `windows`, `electron`, `local-ai`, `ollama`, `voice-assistant`, `desktop-tools`, `privacy`, `typescript`, `react`, `mcp`, `plugins`, `italian`, `open-source`.

   Abilita Issues, segnalazioni private di vulnerabilità (Security → Advisories), Dependabot e protezione del ramo `main` che richiede il workflow di verifica Windows. Importa le [etichette](../.github/labels.json) in Issues → Labels dopo aver controllato quelle esistenti: `good first issue`, `help wanted`, `bug`, `enhancement`, `security`, `documentation`, `performance`, `memory`, `installer`.

4. **Invio e controlli.** Dopo l’autorizzazione separata:
   ```powershell
   git remote add origin <approved-repository-url>
   git push -u origin main
   ```
   Attendi il successo del workflow `Windows verification / Verifica Windows` su quello SHA.

5. **Release e bozza.** Per un nuovo tag `vX.Y.Z` il workflow `.github/workflows/installer.yml` (o la procedura locale documentata in [build verificabili](BUILD-VERIFICATION.it.md)) costruisce l’installer dal commit verificato, esegue installazione/disinstallazione di prova, genera `release-manifest.json` e `SHA256SUMS.txt` sui **file finali caricati dopo pacchetto/firma**, e carica gli asset sulla release del tag. Usa le [note di rilascio](RELEASE.it.md) bilingui e il [modello](../.github/RELEASE_TEMPLATE.md). Non caricare EXE/ZIP locali non verificati. Una release pubblica deve dichiarare le prove realmente eseguite e le lacune (per la 3.2.0: prova su VM/Windows pulita non eseguita, installer non firmato, flusso grafico non cliccato manualmente). Scarica di nuovo gli allegati pubblicati da GitHub e ricalcola dimensione/hash; pubblica solo se coincidono. Se un binario è firmato segui la [firma digitale](CODE-SIGNING.it.md) e dichiara l’identità del firmatario; altrimenti marcalo `unsigned`. Non modificare release di tag precedenti.

6. **Allegato sorgenti.** Se alleghi un archivio, generalo dal commit verificato con `git archive --format=zip -o ../IRIS-<versione>-source.zip HEAD`, ispezionalo, calcola `Get-FileHash -Algorithm SHA256 -LiteralPath <file>` e ricontrollalo dopo il download. Escludi allegati non verificati.

7. **Approvazione finale.** Verifica link e download come visitatore senza accesso. La pubblicazione iniziale del repository, della release dei sorgenti 3.1.1 e dell’installer 3.2.0 è stata autorizzata esplicitamente dal proprietario il 24 dicembre 2026. Per future modifiche di visibilità o release, verifica le segnalazioni private e pubblica solo dopo che gli allegati coincidono con il manifest.
