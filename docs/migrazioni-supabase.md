# Migrazioni automatiche di SecretSanta

GitHub Actions esegue SQL con il client PostgreSQL. Il workflow corre solo su `main` in `Duccio999/SecretSanta` e usa un ambiente GitHub separato. Il login, i gruppi e il deploy Vercel mantengono la configurazione esistente.

Abbiamo valutato Supabase MCP e Supabase CLI. MCP è utile per l’ispezione con un collegamento limitato al progetto, ma non è collegato a questo ambiente. `supabase db push` applica le revisioni che mancano nel registro CLI. Nel nostro caso alcune revisioni possono essere state applicate dal SQL Editor, senza una registrazione CLI. Il workflow usa quindi il catalogo PostgreSQL come prova dello stato effettivo. Mostra anche le versioni registrate dalla CLI, se il registro esiste. Non crea o modifica quel registro. Non serve un token account Supabase, una chiave service role o una variabile client.

## Configurazione iniziale da smartphone

1. Apri [Supabase](https://supabase.com/dashboard) e seleziona **SecretSanta**, il progetto dietro il sito reale. Apri **Connect → Session pooler**. Copia **Host** e il **Project ref**. Lo trovi nell’ID mostrato in **Project Settings → General** o nel nome utente `postgres.<ref>` della connessione. Usa il pooler di sessione sulla porta **5432**.
2. Apri [GitHub → Settings → Environments](https://github.com/Duccio999/SecretSanta/settings/environments). Apri `production-db` se esiste, altrimenti scegli **New environment**, scrivi `production-db` e crea l’ambiente.
3. In **Deployment branches and tags**, scegli **Selected branches and tags**. Aggiungi una regola di tipo **Branch** con nome esatto `main`. Chi può modificare `main` può modificare anche questo workflow, quindi mantieni l’accesso in scrittura al repository limitato alle persone autorizzate.
4. In **Environment variables**, usa **Add environment variable** per ciascuna voce.

   | Nome | Valore |
   | --- | --- |
   | `SUPABASE_PROJECT_REF` | Il riferimento di 20 caratteri del progetto SecretSanta |
   | `SUPABASE_POOLER_HOST` | L’host del Session pooler, senza schema, porta o percorso |
   | `SUPABASE_AUTO_MIGRATE` | `true` per applicare automaticamente le revisioni collaudate. Lascialo vuoto per usare solo il controllo. |

5. In **Environment secrets → Add environment secret**, usa il nome `SUPABASE_DB_PASSWORD` e incolla soltanto la password del database **SecretSanta**. Il workflow usa il ruolo PostgreSQL proprietario del progetto, perché deve sostituire funzioni esistenti. Questa credenziale ha privilegi ampi **dentro SecretSanta**. Se non conosci la password, fermati prima di reimpostarla, perché una rotazione può interrompere altri client dello stesso database.
6. Il workflow scarica automaticamente il certificato CA ufficiale di produzione di Supabase e mantiene `sslmode=verify-full`. Se il progetto richiede un certificato diverso, imposta `SUPABASE_DB_CA_PEM` nelle **Environment variables** con il certificato scaricato dalle impostazioni SSL del progetto, comprese le righe BEGIN/END.
7. Una volta salvate le impostazioni, comunica solo che l’ambiente è pronto. Puoi anche aprire [Actions → Migrazioni Supabase SecretSanta](https://github.com/Duccio999/SecretSanta/actions/workflows/supabase-migrations.yml), toccare **Run workflow**, lasciare il ramo `main` e scegliere **check**. Per l’applicazione una tantum, scegli **apply** dopo un controllo riuscito. Le modifiche successive ai file di migrazione e al runner avviano il flusso automaticamente.

La password resta nel secret dell’ambiente GitHub. Nessuna modifica a Vercel, al frontend o alla configurazione SMTP è necessaria. Il workflow confronta il Project ref configurato con quello pubblicato dal sito prima di usare la credenziale. Se i due riferimenti divergono, non apre la connessione.

## Controlli e comportamento

- **Prima:** verifica l’impronta dei file SQL approvati, le tabelle con RLS, il bucket privato e le sue policy, l’accesso negato alla tabella degli abbinamenti e le definizioni esatte previste delle quattro funzioni. `set_photo` compare come **VECCHIA** o **CORRETTA**. Le prime due migrazioni sono prerequisiti, il runner non le esegue.
- **Durante:** solo `202611300001_reveal_state.sql` è autorizzata all’applicazione. Un lock transazionale impedisce applicazioni sovrapposte. Se la revisione è già presente, è un no-op. Un file nuovo, un hash diverso o una funzione personalizzata interrompono l’applicazione.
- **Dopo:** verifica nuovamente lo schema e confronta i dati protetti e le policy nella stessa transazione. Il confronto include utenti, gruppi, partecipanti, desideri, abbinamenti, esclusioni e metadati del bucket e delle foto. Non legge o riscrive il contenuto delle immagini. I log riportano soltanto esiti, senza righe di dati o impronte.
- **Prova foto:** in modalità `apply`, se nel bucket è già presente un oggetto con il percorso previsto per un partecipante, il workflow usa il ruolo `authenticated` per verificare la lettura privata, chiamare `set_photo` e controllare il risultato restituito da `group_members`. La prova ripristina il percorso originale prima del commit. Se manca una foto compatibile, il workflow segnala che la prova è saltata.
- **In caso di errore:** la transazione viene annullata. Non modificare i permessi per far passare il controllo. Una migrazione futura necessita di revisione, checksum aggiornato e controlli adatti. Un’operazione distruttiva necessita di approvazione esplicita e resta fuori dal runner automatico.

Quando una modifica dell’app dipende da SQL nuovo, pubblica prima il passaggio di migrazione compatibile con la versione corrente e attendi che il workflow abbia successo. Poi integra il codice che ne dipende. Il trigger Vercel su `main` è indipendente dallo stato del job SQL.

## Foto caricata senza collegamento

Il messaggio che invita a riprovare il collegamento senza ricaricare il file raggruppa gli errori `42702`, `PGRST202` e `42883`. Conferma la fase del problema. Per identificare la funzione in uso, leggi l’esito `set_photo` del workflow sul progetto di produzione. Il workflow distingue la versione precedente da quella corretta prima di decidere se eseguire la revisione `202611300001`.
