# IRIS 2.0 Personale · Changelog / Registro delle modifiche

[English](README.md) · [Italiano](README.it.md)

## 3.1.1 · 2026-12-24 · First public source release / Prima release pubblica dei sorgenti

**English** — Published as a source-only release on the official repository (https://github.com/fabydelia2-web/IRIS-2.0-Personale) with tag v3.1.1 (https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/tag/v3.1.1). Adds desktop window and file checks, provider routing, Telegram controls, agent delegation and cancellation, persistent operational knowledge (`system_knowledge`), persistent per-request local telemetry, Ollama memory-pressure tuning, local fallback with profile/memories kept out of cloud requests, and weather city sanitization. Adds bilingual guides, MIT license and attribution notices, issue/PR templates, labels, Dependabot and Windows CI. Adds guides for official distributions, download verification, verifiable builds, Windows code-signing analysis, known security issues and community promotion. Verified on the published snapshot: build exit 0, Node suite **243/243 passing**, `npm audit` 0 vulnerabilities, document worker and Piper/SAPI conversation checks passed, workspace guard passed. Desktop Playwright E2E is blocked without optional Vosk models (the repository includes none); the base, `--voice` and `--extra` runs stop with an explicit missing-model error. Release assets: source archive, `release-manifest.json` and `SHA256SUMS.txt`. No installer, signed binary or official executable is published.

**Italiano** — Pubblicata come release di soli sorgenti sul repository ufficiale (https://github.com/fabydelia2-web/IRIS-2.0-Personale) con tag v3.1.1 (https://github.com/fabydelia2-web/IRIS-2.0-Personale/releases/tag/v3.1.1). Aggiunge controlli su finestre e file, selezione dei fornitori, controlli Telegram, delega agli agenti e annullamento, conoscenza operativa persistente (`system_knowledge`), telemetria locale persistente per richiesta, correzione della pressione memoria Ollama, fallback locale con profilo/ricordi esclusi dalle richieste cloud e sanitizzazione della località meteo. Aggiunge guide bilingui, licenza MIT e avvisi di attribuzione, modelli issue/PR, etichette, Dependabot e CI Windows. Aggiunge guide per distribuzioni ufficiali, verifica download, build verificabili, analisi della firma Windows, problemi di sicurezza noti e promozione della community. Verificato sull’istantanea pubblicata: build uscita 0, suite Node **243/243 superati**, `npm audit` 0 vulnerabilità, controlli documenti e conversazione Piper/SAPI superati, controllo dell’albero superato. E2E desktop Playwright bloccati senza i modelli Vosk facoltativi (il repository non li include); le esecuzioni base, `--voice` e `--extra` si fermano con un errore esplicito di modello mancante. Allegati della release: archivio sorgenti, `release-manifest.json` e `SHA256SUMS.txt`. Nessun installer, binario firmato o eseguibile ufficiale pubblicato.

## 3.1.0 · 2026-12-21

**English** — Text and vision model selection, local memory search, shared tool validation, Italian Piper speech and Windows speech fallback.

**Italiano** — Selezione di modelli per testo e immagini, ricerca nella memoria locale, validazione comune degli strumenti, voce italiana Piper e sintesi Windows di riserva.

## 3.0.0 · 2026-12-20

**English** — Desktop tools and approvals, plugins, MCP integration and isolated development experiments.

**Italiano** — Strumenti desktop e autorizzazioni, plugin, integrazione MCP ed esperimenti di sviluppo isolati.
