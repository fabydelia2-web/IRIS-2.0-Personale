# Procedura di pubblicazione

[English](PUBLISH.md)

**Stato attuale:** questa cartella è una copia pubblica preparata e isolata su un ramo `main` pulito. Nulla è stato inviato, pubblicato, rilasciato o reso pubblico. La preparazione non ha aggiunto alcun remoto GitHub. La pubblicazione richiede l’approvazione esplicita del proprietario.

1. **Fissa revisione e autorità.** Conferma la [verifica licenze](LICENSES.it.md): titolarità di modifiche personali, grafica e documentazione, approvazione del credito collettivo in [LICENSE](../LICENSE) e di [NOTICE](../NOTICE.txt). Controlla commit esatto e identità dell’autore. Tieni fuori dall’albero pubblico registri tecnici privati, profili personali, modelli, log e vecchi binari; questa copia li esclude.

2. **Verifica l’albero pubblico.** Esigi `git status --porcelain` vuoto e registra `git rev-parse HEAD`. Esegui `python .github/check.py`, `npm.cmd ci`, `npm.cmd audit --audit-level=moderate`, `node node_modules/electron/install.js`, `npm.cmd run build`, `npm.cmd test` e le verifiche E2E pertinenti dalla [guida tecnica](DEVELOPMENT.it.md). La CI deve passare sul commit `main` pubblico esatto. Una scansione per schemi è una barriera, non un audit di sicurezza completo.

3. **Impostazioni repository GitHub.** Solo con autorizzazione crea un repository vuoto e invia `main` (non sovrascrivere né inviare alla cieca a un remoto privato esistente). Descrizione suggerita per About:

   > **Your PC. Your AI. Your Rules.** — IRIS 2.0 Personale: local-first Windows AI assistant with persistent memory, voice, Ollama/cloud providers, approved desktop tools, agents, plugins and MCP. Italian UI; English/Italian docs; MIT license.

   Topic suggeriti: `ai-assistant`, `windows`, `electron`, `local-ai`, `ollama`, `voice-assistant`, `desktop-tools`, `privacy`, `typescript`, `react`, `mcp`, `plugins`, `italian`, `open-source`.

   Abilita Issues, segnalazioni private di vulnerabilità (Security → Advisories), Dependabot e protezione del ramo `main` che richiede il workflow di verifica Windows. Importa le [etichette](../.github/labels.json) in Issues → Labels dopo aver controllato quelle esistenti: `good first issue`, `help wanted`, `bug`, `enhancement`, `security`, `documentation`, `performance`, `memory`, `installer`.

4. **Invio e controlli.** Dopo l’autorizzazione separata:
   ```powershell
   git remote add origin <approved-repository-url>
   git push -u origin main
   ```
   Attendi il successo del workflow `Windows verification / Verifica Windows` su quello SHA.

5. **Bozza della prima release.** In Releases → Draft a new release scegli un tag `v3.1.1` libero sullo SHA verificato. Usa le [note di rilascio](RELEASE.it.md) bilingui e il [modello](../.github/RELEASE_TEMPLATE.md). Nessun installer o binario può essere allegato se non costruito dal commit verificato, provato su macchina Windows x64 pulita, controllato per avvisi/licenze e accompagnato da dimensione in byte e SHA-256. Non caricare i vecchi EXE/ZIP locali.

6. **Allegato sorgenti.** Se alleghi un archivio, generalo dal commit verificato con `git archive --format=zip -o ../IRIS-3.1.1-source.zip HEAD`, ispezionalo, calcola `Get-FileHash -Algorithm SHA256 -LiteralPath <file>` e ricontrollalo dopo il download. Escludi allegati non verificati.

7. **Approvazione finale.** Verifica link e download come visitatore senza accesso. Ottieni approvazioni esplicite distinte per visibilità del repository e pubblicazione della release. Solo allora cambia visibilità, conferma le segnalazioni private e pubblica la bozza.
