# Verifica delle licenze

[English](LICENSES.md)

## Licenza del progetto

La [licenza MIT](../LICENSE) nella radice copre i contributi originali e il lavoro adattato, con due righe di copyright: Harsh Pandey per le parti derivate da IRIS AI v1.2.3 e il credito collettivo **IRIS 2.0 Personale contributors**. I termini originali esatti sono conservati separatamente in [LICENSE-IRIS.txt](../LICENSE-IRIS.txt); [NOTICE.txt](../NOTICE.txt) registra provenienza e perimetro.

**Conferma prima della pubblicazione:** il manutentore deve confermare di detenere i diritti per rilasciare con MIT modifiche personali, documentazione e grafica generata, e approvare il credito collettivo di copyright. Qui non viene inventato alcun nome legale reale; se il manutentore preferisce un credito diverso, aggiorni LICENSE, NOTICE e i metadati del pacchetto prima di pubblicare.

## Provenienza originale

- Base: [FlowShift-in/IRIS-AI](https://github.com/FlowShift-in/IRIS-AI/tree/v1.2.3), tag `v1.2.3`, commit `6d1ddae34f9cd79cee9104cc7509e86fea6b47c3`.
- Licenza originale: MIT, Copyright (c) 2026 Harsh Pandey; `LICENSE-IRIS.txt` locale è il testo originale (cambiano solo i fine riga).
- Confronto con l’albero originale: la sovrapposizione diretta è concentrata sulla persistenza conversazioni/memoria (`src/main/logic/iris-memory-save.ts`, circa 85% di righe condivise) e sull’attraversamento del grafo macro (`src/renderer/src/code/macro-executor.ts`, circa 71%); note, voce, utilità audio e il resto dell’app sono stati in gran parte riscritti o creati ex novo. L’adattamento cita questi schemi in NOTICE.
- README/SECURITY e contatti personali originali non sono stati copiati. I file icona in `assets/` sono generati da `scripts/icon.py` da grafica del progetto.

## Dipendenze npm

Il lockfile contiene **178** voci, tutte con licenza dichiarata e hash di integrità. `docs/dependencies.csv` corrisponde esattamente a `package-lock.json`. Conteggi:

- MIT: 165
- ISC: 5
- OFL-1.1: 2 (`@fontsource-variable/manrope 5.3.2`, `@fontsource/ibm-plex-mono 5.3.2`)
- BlueOak-1.0.0: 1 (`graceful-fs 4.2.12`)
- BSD-3-Clause: 1 (`ieee754 1.2.1`)
- Apache-2.0: 1 (`sumchecker 3.0.1`)
- WTFPL: 1 (`truncate-utf8-bytes 1.0.2`)
- WTFPL OR ISC: 1 (`sanitize-filename 1.6.5`)
- WTFPL OR MIT: 1 (`utf8-byte-length 1.0.5`)

Sono tutte licenze permissive o che richiedono solo avvisi, compatibili con la distribuzione dell’opera combinata sotto MIT se si conservano copyright e licenze. Conserva le licenze OFL dei font Manrope e IBM Plex Mono. `licenses/` contiene avvisi selezionati (`@react-three-fiber.txt`, `Apache-2.0.txt`, `saxes.txt`, `FreeLLMAPI.txt`); i pacchetti installati portano le proprie licenze e `scripts/pack.cjs` copia i testi delle dipendenze nelle build portatili.

## Binari, componenti opzionali e distribuzione

Il repository sorgente non include pesi di modelli, modelli Vosk, runtime/voci Piper, FreeLLMAPI, runtime Python incorporato né binari Electron/Chromium. Per distribuire una build portatile verifica e includi gli avvisi per:

- runtime Electron/Chromium (file di licenza forniti da Electron/Chromium);
- `unpdf`/PDF.js e componenti inclusi;
- modulo nativo Koffi e DLL native Vosk, inclusi gli avvisi del runtime GCC dove applicabili;
- modelli Vosk (Apache-2.0, scaricati separatamente);
- FreeLLMAPI se incluso come app opzionale separata (MIT, Copyright (c) 2026 Tashfeen Ahmed, v0.16.79);
- runtime/voci Piper secondo i termini originali.
- runtime Python incorporato 3.11.9 (PSF License) e wheel elencate in `requirements-runtime.txt`: l’inventario e i testi di licenza sono generati in `Licenze/Python-runtime.txt` e `Licenze/` dal runtime di build, e vengono copiati nell’installer.

I metadati npm non sostituiscono il controllo della distribuzione effettiva per testi di licenza, avvisi ed eventuali obblighi di offerta sorgenti. Questa verifica è documentazione tecnica, non consulenza legale.
