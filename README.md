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

## Attivare Supabase

1. Crea un progetto Supabase **nuovo e dedicato**, nel piano gratuito se idoneo.
2. Applica in ordine `supabase/migrations/202611290001_initial.sql` e `202611290002_storage.sql` tramite SQL Editor. La seconda richiede Supabase Storage.
3. Imposta `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_ANON_KEY` in `.env.local` e nelle variabili Vercel. Sono configurazioni pubbliche; non usare mai una chiave service-role nel client.
4. In Authentication configura Site URL e redirect ammessi per origine locale e dominio Vercel. Abilita email OTP/magic link, configura SMTP per consegna affidabile e verifica i limiti del provider. Non disattivare la verifica email.
5. Riavvia/ricompila dopo variazioni alle variabili NEXT_PUBLIC.
6. Prova con almeno tre account email veri e due browser separati: creazione, invito, desideri, foto, esclusioni, estrazione, recupero da altro dispositivo. I test locali SQL non verificano SMTP, gateway REST o Storage gestito.

## Deploy Vercel

Importa `Duccio999/SecretSanta`, framework Next.js, build `npm run build`. Aggiungi le due variabili pubbliche e configura il dominio definitivo nei redirect Supabase. Prima prova un deployment preview. Non distribuire come servizio pubblico prima dei controlli sotto. Nessun deployment è stato creato da questo checkout.

## Sicurezza

L'estrazione avviene interamente nella funzione PostgreSQL `draw_event`: cammini aumentanti su grafo bipartito, ordine casuale mediante `gen_random_uuid`, nessuna autoassegnazione, esclusioni, corrispondenza biunivoca. Non promette distribuzione uniforme tra tutte le permutazioni valide. Un lock sulla riga evento serializza iscrizioni, esclusioni e sorteggio. Fallimenti annullano l'intera transazione. Nessun mapping completo raggiunge frontend/API dell'organizzatore. La funzione `my_recipient` usa soltanto `auth.uid()`.

RLS attiva, accesso diretto alle tabelle sensibili revocato, RPC definer con search_path fissato e privilegi minimi. I codici invito sono casuali a 96 bit. Creazioni/iscrizioni hanno limiti per utente; Supabase deve gestire anche limiti IP e autenticazione. Le foto sono riconvertite in JPEG 512×512 nel browser, bucket privato limitato a JPEG/2MB, URL firmati 10 minuti, accesso ai soli membri. La validazione indipendente dei byte sul server e scansione delle immagini devono essere aggiunte prima di aprire upload a pubblico non fidato; MIME e dimensione nello storage non bastano a provare il contenuto.

## Test

```sh
npm run typecheck
npm test
npm run build
npm run test:e2e
```

Playwright usa Chromium di sistema (`/usr/bin/chromium`), configurabile con `PLAYWRIGHT_CHROMIUM_EXECUTABLE`. Il progetto mobile emula iPhone su Chromium: **non è una verifica Safari/iOS reale**. Screenshot in `artifacts/`.

Per SQL, avvia un PostgreSQL 17 isolato, copia la prima migrazione in `/tmp/migration.sql` nel container e lancia `tests/database.sql` su un database vuoto. Crea mock di `auth.users` e `auth.uid`; non usare su un progetto Supabase reale. Poi lancia `tests/stress.sql`. Il test Storage richiede il servizio Supabase reale.

## Stato e limiti prima del lancio pubblico

Implementati: homepage, demo, accesso email, gruppi multipli, inviti e condivisione nativa, iscrizioni, avatar, foto/ritaglio, desideri privati, aggiornamento periodico ogni 5s, estrazione sicura, reveal, esclusioni direzionali (ripetibili per reciprocità), modifica evento, rimozione membri prima del sorteggio, cancellazione gruppo, reset esplicito e promemoria WhatsApp. La notifica del reset è manuale; il dialogo avvisa l'organizzatore. Nessun servizio email transazionale aggiuntivo è collegato.

Da completare/verificare prima del lancio pubblico: chiusura iscrizioni separata dall'estrazione, cover personalizzate, cancellazione autonoma account e rimozione automatica oggetti Storage quando un evento viene eliminato, notifica automatica reset, validazione server immagini, rate limit per IP, audit con Supabase reale e test browser Safari/Android, informativa privacy definitiva (titolare, contatti, basi giuridiche, conservazione e fornitori). Il countdown mostra i giorni; gli stati finali evento non sono automatizzati. Messaggi anonimi, suoni, PWA e notifiche push non implementati.

Non presentare questo stato come pronto per pubblico sconosciuto. Per cancellazioni personali prima dell'attivazione della procedura autonoma serve un amministratore autorizzato nel progetto dedicato; non distribuire chiavi privilegiate.

## Manutenzione e costi

Aggiorna dipendenze con revisione del lockfile e riesegui build, SQL, E2E. Conserva backup prima delle migrazioni, monitora quote database, Storage, banda ed email; imposta limiti di conservazione. Nessun servizio a pagamento acquistato. I piani gratuiti dipendono da quote e condizioni Supabase/Vercel (verificare l'idoneità d'uso); SMTP può richiedere un fornitore esterno. Nessun costo operativo può essere garantito senza volumi e configurazione effettivi.
