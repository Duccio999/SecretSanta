# Sottolalbero

Secret Santa multi-gruppo, in italiano. Progetto indipendente: nessuna risorsa di altri prodotti viene utilizzata.

## Sviluppo

Node 24, npm 11. Nel checkout `/workspace/SecretSanta`:

```sh
npm ci --cache /workspace/.npm-cache
cp .env.example .env.local # solo se il file non esiste già
npm run dev
```

Senza configurazione Supabase funziona esclusivamente la demo, con dati fittizi. I gruppi reali non vengono simulati e non sono salvati nel browser.

## Accesso e recapito email

Per diagnosticare il limite invii, configurare SMTP e Google da smartphone e collaudare l’anteprima, consulta la [guida dell’accesso](docs/accesso-email.md). Il [template email](docs/email/accesso.html) mantiene il link di verifica Supabase.

## Attivare Supabase

1. Crea un progetto Supabase **nuovo e dedicato**, nel piano gratuito se idoneo.
2. In un progetto vuoto esegui in ordine i tre file della cartella `supabase/migrations/` tramite SQL Editor. Su un progetto esistente che ha già le prime due migrazioni, esegui solo `202611300001_reveal_state.sql` dopo averlo collaudato in un progetto di prova. Aggiorna quattro funzioni senza riscrivere i dati.
3. Imposta `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_ANON_KEY` in `.env.local` e nelle variabili Vercel. Sono configurazioni pubbliche; non usare mai una chiave service-role nel client.
4. In Authentication configura Site URL e redirect ammessi per origine locale e dominio Vercel. Abilita email OTP/magic link, configura SMTP per consegna affidabile e verifica i limiti del provider. Non disattivare la verifica email.
5. Riavvia/ricompila dopo variazioni alle variabili NEXT_PUBLIC.
6. Prova in un progetto di collaudo con sei account autorizzati e browser separati: creazione, invito, desideri, foto, esclusioni, estrazione, recupero da altro dispositivo. I test locali SQL non verificano SMTP, gateway REST o Storage gestito.

## Deploy Vercel

Importa `Duccio999/SecretSanta`, framework Next.js, build `npm run build`. Aggiungi le due variabili pubbliche e configura il dominio definitivo nei redirect Supabase. Prima prova un deployment preview. Non distribuire come servizio pubblico prima dei controlli sotto. La versione pubblica usa il dominio Vercel di produzione. Per il redesign fai riferimento alla [guida della revisione](docs/revisione-natale.md).

## Sicurezza

L'estrazione avviene interamente nella funzione PostgreSQL `draw_event`: cammini aumentanti su grafo bipartito, ordine casuale mediante `gen_random_uuid`, nessuna autoassegnazione, esclusioni, corrispondenza biunivoca. Non promette distribuzione uniforme tra tutte le permutazioni valide. Un lock sulla riga evento serializza iscrizioni, esclusioni e sorteggio. Fallimenti annullano l'intera transazione. Nessun mapping completo raggiunge frontend/API dell'organizzatore. La funzione `my_recipient` usa soltanto `auth.uid()`.

RLS attiva, accesso diretto alle tabelle sensibili revocato, RPC definer con search_path fissato e privilegi minimi. I codici invito sono casuali. Quelli ruotati dopo un reset usano un UUID casuale senza trattini. Creazioni/iscrizioni hanno limiti per utente; Supabase deve gestire anche limiti IP e autenticazione. Le foto sono riconvertite in JPEG 512×512 nel browser, bucket privato limitato a JPEG/2MB, URL firmati 10 minuti, accesso ai soli membri. La validazione indipendente dei byte sul server e scansione delle immagini devono essere aggiunte prima di aprire upload a pubblico non fidato; MIME e dimensione nello storage non bastano a provare il contenuto.

## Test

```sh
npm run typecheck
npm test
npm run build
npm run test:e2e
```

Playwright usa Chromium di sistema (`/usr/bin/chromium`), configurabile con `PLAYWRIGHT_CHROMIUM_EXECUTABLE`. I progetti Playwright emulano iPhone 13 e Pixel 7 su Chromium. La suite non misura il comportamento di Safari su un dispositivo fisico. Gli screenshot generati finiscono in `test-results/`.

Per SQL, avvia un PostgreSQL 17 isolato, copia la prima migrazione in `/tmp/migration.sql` nel container e lancia `tests/database.sql` su un database vuoto. Crea mock di `auth.users` e `auth.uid`; non usare su un progetto Supabase reale. Esegui poi la nuova migrazione `202611300001_reveal_state.sql`, `tests/stress.sql`, `tests/reset.sql` e `tests/storage.sql`. Quest’ultimo applica le policy reali a un catalogo Storage simulato e richiede una copia del file `202611290002_storage.sql` nel container in `/tmp/sottolalbero-qa-storage-migration.sql`. Per il collaudo completo delle API Supabase serve un progetto separato.

### Percorso browser con sei partecipanti fittizi

Usa esclusivamente un container PostgreSQL locale con nome `sottolalbero-db` e un database inizialmente vuoto chiamato `sottolalbero_browser_qa`. In quel database carica `tests/database.sql` con la prima migrazione in `/tmp/migration.sql`, quindi `202611300001_reveal_state.sql`. Il test avvia browser separati con account su `example.test`, chiama le RPC attraverso PostgREST locale e simula callback email e trasporto Storage.

Per preparare PostgREST, crea il ruolo fittizio sul container PostgreSQL e collega il server API solo a loopback. Le credenziali seguenti valgono esclusivamente per questa fixture.

```sh
docker exec sottolalbero-db psql -U postgres -d sottolalbero_browser_qa -v ON_ERROR_STOP=1 \
  -c "create role sottolalbero_qa_http login noinherit password 'local-postgrest-test'; grant anon, authenticated to sottolalbero_qa_http;"
docker run -d --name sottolalbero-qa-postgrest --link sottolalbero-db:database \
  -p 127.0.0.1:3311:3000 \
  -e PGRST_DB_URI=postgres://sottolalbero_qa_http:local-postgrest-test@database:5432/sottolalbero_browser_qa \
  -e PGRST_DB_ANON_ROLE=anon \
  -e PGRST_JWT_SECRET=only-a-local-fixture-signing-key-40-bytes \
  postgrest/postgrest:v14.5
```

Avvia il collaudo con una build locale che usa l’origine di test.

```sh
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:3300 NEXT_PUBLIC_SUPABASE_ANON_KEY=local-synthetic-browser-key npm run build
SOTTOLALBERO_POSTGRES_E2E=1 npm run test:e2e
```

Ricompila con le variabili effettive prima di usare quel checkout per un altro ambiente. La build di QA è esclusivamente locale. Per il collaudo da smartphone e la configurazione Vercel Preview, consulta la [guida della revisione](docs/revisione-natale.md).

## Stato e limiti prima del lancio pubblico

Implementati: homepage, demo, accesso email, gruppi multipli, inviti e condivisione nativa, iscrizioni, avatar, foto/ritaglio, desideri privati, aggiornamento periodico ogni 5s, estrazione sicura, reveal, esclusioni direzionali (ripetibili per reciprocità), modifica evento, rimozione membri prima del sorteggio, cancellazione gruppo, chiusura delle iscrizioni separata dall’estrazione, reset esplicito e promemoria WhatsApp. La notifica del reset è manuale; il dialogo avvisa l'organizzatore. Nessun servizio email transazionale aggiuntivo è collegato.

Da completare o verificare prima di estendere l’uso pubblico: cover personalizzate, cancellazione autonoma account e rimozione automatica oggetti Storage quando un evento viene eliminato, notifica automatica reset, validazione server immagini, rate limit per IP, audit con Supabase reale e test browser Safari/Android, informativa privacy definitiva (titolare, contatti, basi giuridiche, conservazione e fornitori). Il countdown mostra i giorni; gli stati finali evento non sono automatizzati. Messaggi anonimi, suoni, PWA e notifiche push non implementati.

Per cancellazioni personali prima dell'attivazione della procedura autonoma serve un amministratore autorizzato nel progetto dedicato; non distribuire chiavi privilegiate.

## Manutenzione e costi

Aggiorna dipendenze con revisione del lockfile e riesegui build, SQL, E2E. Conserva backup prima delle migrazioni, monitora quote database, Storage, banda ed email; imposta limiti di conservazione. Nessun servizio a pagamento acquistato. I piani gratuiti dipendono da quote e condizioni Supabase/Vercel (verificare l'idoneità d'uso); SMTP può richiedere un fornitore esterno. Nessun costo operativo può essere garantito senza volumi e configurazione effettivi.
