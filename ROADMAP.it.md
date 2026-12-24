# Piano di sviluppo

[English](ROADMAP.md)

Priorità proposte senza date vincolanti. Per ogni voce indica un controllo riproducibile. Questo piano è un punto di partenza condiviso, non un confine: nuove direzioni, fork ed esperimenti sono benvenuti e chiunque può proporre o realizzare qualcosa che non è elencato qui.

1. **Linea pubblica dei sorgenti.** Mantieni verificati attribuzione del copyright e diritti di ridistribuzione, tieni fuori dall’albero pubblico registri tecnici sensibili e profili e mantieni verde la CI Windows sul commit `main` pubblico esatto.

2. **Release portatile.** Verifica avvisi e avvio su macchina pulita, prova voce e permessi desktop e registra dimensioni in byte e hash SHA-256 sui file finali. Pubblica un manifest di release legato al commit sorgente e alla data di build e valuta la firma digitale prima di consigliare binari ufficiali. Valuta un installer separato solo dopo prove dedicate di installazione e disinstallazione.

3. **Accoglienza della community.** Migliora la guida al primo avvio, raccogli difficoltà iniziali in entrambe le lingue e riproduci segnalazioni su memoria, accessibilità e prestazioni con dati sintetici.

4. **Hardening e copertura.** Rivedi i confini di permessi e autonomia emersi dall’audit indipendente, aggiungi test di regressione per convalida mittente IPC e percorsi e amplia la copertura E2E dove sono disponibili risorse opzionali. Le voci di sicurezza aperte sono elencate nei [problemi di sicurezza noti](docs/KNOWN-VULNERABILITIES.it.md).
