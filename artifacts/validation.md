# Verifiche del 29 novembre 2026

- npm ci con lockfile: passato.
- Build Next.js di produzione e TypeScript: passati.
- Playwright: 8/8 passati (Chromium desktop e viewport iPhone; nessun Safari reale).
- Flussi E2E: homepage/modulo, invito, estrazione demo e reveal, foto demo con ritaglio e tastiera. Screenshot nella stessa cartella.
- PostgreSQL 17: migrazione principale applicata su database isolato con mock auth Supabase; creazione, iscrizioni, esclusioni, desideri aggiornati, permessi e segretezza verificati.
- Estrazione impossibile: rifiutata senza righe parziali né cambio stato.
- Doppia estrazione sequenziale: rifiutata.
- Due richieste concorrenti in connessioni distinte: esattamente un successo, seconda rifiutata.
- 38 gruppi di dimensioni 3–40 con esclusioni che ammettono soltanto un ciclo valido: passati.
- npm audit --omit=dev: 0 vulnerabilità segnalate al momento della verifica.

Non verificati: progetto Supabase remoto, email reali e recupero su altro dispositivo, REST/PostgREST, migrazione Storage e caricamento remoto, Vercel, Safari reale, Chrome Android reale, reti lente. Mancano i servizi e gli accessi necessari per il collaudo online. Consultare README per gli aspetti ancora da completare prima del lancio pubblico.
