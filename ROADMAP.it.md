# Piano di sviluppo

[English](ROADMAP.md)

Priorità proposte senza date vincolanti. Per ogni voce indica un controllo riproducibile. Questo piano è un punto di partenza condiviso, non un confine: nuove direzioni, fork ed esperimenti sono benvenuti e chiunque può proporre o realizzare qualcosa che non è elencato qui.

1. **Linea pubblica dei sorgenti.** Mantieni verificati attribuzione del copyright e diritti di ridistribuzione, tieni fuori dall’albero pubblico registri tecnici sensibili e profili e mantieni verde la CI Windows sul commit `main` pubblico esatto.

2. **Installer e release firmate.** L’installer 3.2.0 è pubblicato come non firmato con checksum e manifest; restano da fare prova su macchina virtuale/Windows pulita, riproducibilità controllata, firma digitale e aggiornamento automatico. Verifica avvisi, voce e permessi desktop anche su hardware rappresentativo.

3. **Accoglienza della community.** Migliora la guida al primo avvio, raccogli difficoltà iniziali in entrambe le lingue e riproduci segnalazioni su memoria, accessibilità e prestazioni con dati sintetici.

4. **Hardening e copertura.** Rivedi i confini di permessi e autonomia emersi dall’audit indipendente, aggiungi test di regressione per convalida mittente IPC e percorsi e amplia la copertura E2E dove sono disponibili risorse opzionali. Le voci di sicurezza aperte sono elencate nei [problemi di sicurezza noti](docs/KNOWN-VULNERABILITIES.it.md).
