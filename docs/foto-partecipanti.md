# Diagnosi delle foto dei partecipanti

L’app salva un JPEG quadrato di 512 pixel nel bucket privato `avatars`, al percorso `<event-id>/<user-id>.jpg`. Il browser ridimensiona le immagini grandi per il ritaglio e comprime il risultato prima dell’invio. Il supporto HEIC dipende dal decoder del browser. Se manca, esporta in JPEG. La fotocamera e il selettore sono controlli nativi aperti dai pulsanti modali.

Il salvataggio verifica l’identità della sessione, carica il file, collega il percorso al partecipante e verifica l’accesso all’anteprima privata con un URL firmato. Se il collegamento o la firma falliscono puoi riprendere dalla fase fallita lasciando aperto il ritaglio. La sostituzione usa lo stesso percorso con upsert. Una firma già emessa in un altro browser può restare in uso fino al rinnovo.

Le regole Storage consentono la lettura ai membri, l’inserimento e l’aggiornamento della propria foto e non espongono un’operazione di eliminazione per i partecipanti. La tabella `participants` rimane protetta. La RPC `set_photo` scrive solo per `auth.uid()` se appartiene al gruppo. Il client usa `group_members` per verificare il percorso scritto. Non concedere permessi diretti aggiuntivi a `participants`.

## Il file c’è, ma l’app mostra un errore

In **Supabase → SQL Editor → New query**, esegui [la query in sola lettura](diagnosi-foto.sql). Mostra lo stato delle tre migrazioni, il tipo di funzione `set_photo`, le policy previste e conteggi senza nomi o URL.

- Se `set_photo` mostra **VECCHIA: event_id ambiguo**, applica [`202611300001_reveal_state.sql`](../supabase/migrations/202611300001_reveal_state.sql) con `BEGIN;` e `COMMIT;` attorno, solo se schema e Storage risultano OK e la lettura diretta degli abbinamenti è negata. Riesegui la diagnosi per confermare **CORRETTA**. La migrazione sostituisce funzioni esistenti. La sua applicazione è stata verificata su dati fittizi già popolati.
- Se la funzione è **CORRETTA**, non ripetere la migrazione. In **Logs**, cerca `/rest/v1/rpc/set_photo` per il collegamento o `/storage/v1/object/sign/avatars` per la firma dell’anteprima. Condividi fase, stato HTTP e codice, senza URL firmati, credenziali, percorsi o dati dei partecipanti. Il client registra solo fase, codice e stato in console.
- In PostgreSQL isolato la funzione originale ha restituito `42702` per il riferimento ambiguo a `event_id`. Dopo la migrazione lo stesso tentativo ha scritto il percorso atteso. L’esistenza del JPEG in produzione dimostra l’upload, ma da sola non identifica quale operazione successiva sia fallita.

## Pubblicazione automatica

Il collegamento Git Vercel pubblica da `main`. Il workflow GitHub **Verifica produzione** controlla in sola lettura che la homepage e l’illustrazione rispondano e che l’intestazione `X-Sottolalbero-Revision` corrisponda al commit atteso. Non richiede token. Se il workflow non parte, controlla l’accesso a GitHub Actions per il solo repository. Se il sito risponde senza revisione, verifica in Vercel l’accesso alle **System Environment Variables**. Un collaudo con identità reale rimane necessario per confermare Storage e Supabase gestiti.

Per controlli autenticati del deployment usa un’integrazione ufficiale con accesso al solo progetto, oppure consulta GitHub Actions. Per l’SQL di produzione serve un accesso amministrativo autorizzato e protetto. Evita di collegare segreti amministrativi alla build pubblica o a un workflow attivato da PR.
