# Sottolalbero da smartphone

Puoi gestire GitHub, Supabase e Vercel dal browser. Se Safari o Chrome nasconde un pulsante, apri il menu del browser e scegli **Richiedi sito desktop** o **Sito desktop**. In posizione orizzontale il SQL Editor ha più spazio.

## 1. Controlla il salvataggio su GitHub

Apri il [repository SecretSanta](https://github.com/Duccio999/SecretSanta) e seleziona **Code**. Dopo il push, sul ramo `main` dovresti vedere `README.md`, `package-lock.json`, `app/` e `supabase/migrations/`. Apri l'ultimo commit per confrontare il suo identificativo con quello ricevuto in chat.

Se GitHub mostra ancora **Quick setup**, il primo commit non è arrivato. Il push può essere eseguito da Codex nel cloud. Se GitHub nega l'accesso in scrittura, concedi l'accesso al repository dedicato nell'integrazione GitHub di Codex e fai riprovare il push. L'archivio ZIP è una copia scaricabile, mentre il push mantiene percorsi e cronologia.

## 2. Prepara Supabase

1. Apri la [dashboard Supabase](https://supabase.com/dashboard), tocca **New project** e crea un progetto dedicato a SecretSanta. Conserva la password del database in un gestore di password.
2. Quando il progetto è pronto, apri [la cartella delle migrazioni su GitHub](https://github.com/Duccio999/SecretSanta/tree/main/supabase/migrations). Apri `202611290001_initial.sql` e usa **Copy raw file**. Se il pulsante è nascosto, apri **Raw** e copia il testo integrale dalla pagina.
3. In Supabase apri **SQL Editor → New query**, incolla il file e tocca **Run**. Prosegui dopo che l'esecuzione segnala successo.
4. Ripeti con `202611290002_storage.sql` in una nuova query. Se un file segnala un errore, conserva il messaggio e condividilo in chat senza password o token prima di rilanciarlo.
5. In **Connect** o nelle impostazioni **API Keys** individua il **Project URL** e la chiave pubblica **Publishable key** o **anon**. Ti serviranno nei due campi Vercel. Tieni nel progetto Supabase le chiavi **secret** e **service_role**.

## 3. Collega Vercel e verifica l'accesso

1. Apri la [dashboard Vercel](https://vercel.com/dashboard), scegli **Add New → Project** e importa `Duccio999/SecretSanta`. Se richiesto, consenti all'integrazione Vercel l'accesso a quel repository GitHub. Mantieni il preset **Next.js** e la cartella radice del repository.
2. In **Environment Variables** aggiungi `NEXT_PUBLIC_SUPABASE_URL` con il **Project URL** e `NEXT_PUBLIC_SUPABASE_ANON_KEY` con la chiave pubblica. Applica le variabili agli ambienti che userai, **Preview** e **Production**. Se aggiorni le variabili dopo una build, esegui un nuovo deploy da **Deployments** per includerle.
3. Il primo deploy importato da `main` può creare un URL **Production**. Per una prova su un URL **Preview**, puoi usare un ramo diverso da `main` e avviarne un deploy dalla scheda **Deployments**.
4. Copia l'URL Vercel usato per la prova. In Supabase apri **Authentication → URL Configuration** e registra quell'origine tra i **Redirect URLs**, includendo il percorso della homepage. Imposta il dominio stabile nel campo **Site URL** quando è disponibile. Se provi inviti con codice nella query, verifica che il link ricevuto via email torni all'invito. Limita i redirect ai domini del progetto.
5. Apri il sito sullo smartphone e prova il gruppo con tre account autorizzati, passando dal link d'invito al link email e poi all'estrazione. Per più indirizzi potrebbe servire un SMTP dedicato, perché il servizio email predefinito di Supabase ha limiti sui destinatari e sulla frequenza. Per il collaudo e i punti ancora aperti prima del lancio pubblico, vedi il [README](../README.md).
