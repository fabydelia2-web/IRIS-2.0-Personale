# Procedura di pubblicazione

[English](PUBLISH.md)

**Stato attuale:** pubblicata il 24 dicembre 2026 come repository pubblico [github.com/fabydelia2-web/IRIS-2.0-Personale](https://github.com/fabydelia2-web/IRIS-2.0-Personale) con la release di soli sorgenti [v3.1.1](https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/tag/v3.1.1). La cronologia tecnica privata è stata archiviata separatamente e non fa parte del repository pubblico. La pubblicazione è stata autorizzata esplicitamente dal proprietario; mantieni la checklist seguente per future release e modifiche alle impostazioni. Regole di distribuzione, campi del manifest e passaggi di verifica sono definiti in [distribuzioni ufficiali](DISTRIBUTION.it.md) e [build verificabili](BUILD-VERIFICATION.it.md); i requisiti di firma sono in [firma digitale](CODE-SIGNING.it.md).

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

5. **Bozza della prima release.** In Releases → Draft a new release scegli un tag `v3.1.1` libero sullo SHA verificato. Usa le [note di rilascio](RELEASE.it.md) bilingui e il [modello](../.github/RELEASE_TEMPLATE.md). Nessun installer o binario può essere allegato se non costruito dal commit verificato, provato su macchina Windows x64 pulita, controllato per avvisi/licenze e accompagnato da dimensione in byte e SHA-256. Non caricare i vecchi EXE/ZIP locali. Prima di pubblicare compila e allega `release-manifest.json` e `SHA256SUMS.txt` con versione, tag, commit completo, date UTC di build/pubblicazione, workflow/provenienza, changelog, stato della firma e hash calcolati sui **file finali caricati dopo firma/pacchetto**. Scarica di nuovo gli allegati della bozza da GitHub e ricalcola dimensione/hash; pubblica solo se coincidono. Se un binario è firmato segui la [firma digitale](CODE-SIGNING.it.md) e dichiara l’identità del firmatario; altrimenti marcalo `unsigned`. Usa la protezione di release immutabile se disponibile.

6. **Allegato sorgenti.** Se alleghi un archivio, generalo dal commit verificato con `git archive --format=zip -o ../IRIS-3.1.1-source.zip HEAD`, ispezionalo, calcola `Get-FileHash -Algorithm SHA256 -LiteralPath <file>` e ricontrollalo dopo il download. Escludi allegati non verificati.

7. **Approvazione finale.** Verifica link e download come visitatore senza accesso. La pubblicazione iniziale del repository e della release dei sorgenti 3.1.1 è stata approvata esplicitamente dal proprietario il 24 dicembre 2026. Per future modifiche di visibilità o release, ottieni approvazione esplicita, verifica le segnalazioni private e pubblica solo dopo che gli allegati della bozza coincidono con il manifest.
