# Revisione di Sottolalbero

La revisione parte dal commit `7cf41ca` e conserva Next.js, l’autenticazione email, le tabelle e le firme delle RPC esistenti. La homepage e la demo si possono provare su un deployment Preview anche senza un database. Per verificare i gruppi reali in anteprima usa un progetto Supabase separato.

## Audit iniziale

| Priorità | Evidenza e problema | Intervento |
| --- | --- | --- |
| P0 | Il cloud respinge il tunnel verso il dominio pubblico Vercel. Playwright riceve `ERR_TUNNEL_CONNECTION_FAILED`, curl riceve 403 dal proxy. L’utente aveva constatato che il sito inviava email, ma con ritorno al precedente URL locale. | Test del backend su un database isolato e istruzioni per il redirect. Il collaudo sul dominio pubblico resta pendente. |
| P1 | L’iscrizione e la creazione cambiavano schermata per il login e perdevano i campi. L’invito inserito manualmente non veniva riportato nell’URL di ritorno. | Modulo ripreso al rientro, bozza nella sessione della scheda e codice invito esplicito nel callback. In un altro browser si riapre il modulo d’invito, con i campi da compilare. |
| P1 | La RPC `set_photo` falliva in PostgreSQL perché `event_id` era ambiguo. L’anteprima del taglio era calcolata diversamente dal JPEG salvato. | Correzione SQL retrocompatibile e canvas condiviso tra anteprima e salvataggio. |
| P1 | Una risposta tardiva della lista desideri poteva azzerare il testo appena digitato. L’elenco gruppi veniva letto una sola volta all’accesso. | Caricamento che preserva le modifiche in corso, elenco aggiornato quando si apre e richieste del gruppo annullate al cambio di schermata. |
| P1 | La rivelazione e il reset potevano sovrapporsi. Non esisteva una ripresa diretta del proprio risultato su un altro dispositivo. | La rivelazione acquisisce un lock condiviso sullo stesso evento che blocca il reset. Il gruppo espone il proprio stato di apertura, così la UI può saltare l’animazione. |
| P1 | PostgREST può restituire un oggetto con ID nullo per un invito inesistente. Il reset dipendeva dallo schema in cui era stata installata l’estensione pgcrypto. | Il client rifiuta inviti senza ID. Il reset genera il nuovo codice con una funzione PostgreSQL integrata, verificata con pgcrypto fuori da public. |
| P2 | La condivisione poteva fallire in silenzio. Nella pagina del gruppo c’era una voce di navigazione che puntava a una sezione assente. | Link selezionabile, copia, WhatsApp e condivisione nativa. Navigazione contestuale, dialoghi con ritorno del focus, caricamento ed errori leggibili. |
| P2 | Scena piatta, dashboard generica e rivelazione breve. Emoji al posto di avatar illustrati. | Una scena illustrata con abete e neve, tipografia locale, avatar a forma di addobbi, dashboard e pacco con la stessa direzione visiva. |
| P3 | Nessuna anteprima dei link con grafica dedicata. | Open Graph, favicon, canonical della homepage e intestazione noindex per gli inviti. Audio e stato Regalo acquistato restano fuori da questa iterazione. |

L’analisi del dominio pubblicato è limitata al tentativo di navigazione e alle evidenze già fornite dall’utente. I risultati del database locale e della demo non provano la configurazione in produzione. Nessun gruppo reale è stato usato.

## Scelte del redesign

- Illustrazione originale generata per questa revisione, con asset WebP dedicati a desktop e mobile. Font Cormorant Garamond e DM Sans self-hosted con licenze nel repository.
- In primo piano ci sono creazione e partecipazione. I controlli della scena accendono l’albero e aprono il gruppo di prova. Neve su più piani, luci con sfasamenti diversi, stella cadente e microinterazioni leggere.
- La dashboard mostra data, luogo, stato, budget e conto alla rovescia. Gli avatar hanno una cornice a forma di addobbo. Il client riusa gli URL firmati delle foto e sospende il polling quando la scheda è nascosta.
- Il regalo dura circa 3,1 secondi. Il nastro si scioglie, il coperchio si solleva e luce e scintille introducono il ritratto, i desideri e il budget. Con movimento ridotto e quando si rivede un abbinamento già aperto, il risultato compare direttamente.
- Il secondo ciclo ha corretto disposizione del titolo mobile, contrasto della cima dell’albero, azioni della demo e dimensioni del controllo per rimuovere un partecipante.

## Valutazione dopo il secondo ciclo

| Criterio | Voto | Motivazione |
| --- | ---: | --- |
| Identità visiva | 8 | Tipografia, palette e ornamenti funzionano insieme. Il marchio resta volutamente semplice. |
| Atmosfera natalizia | 9 | Abete, neve, baita e pacchi definiscono la scena. La dashboard riprende la stessa atmosfera. |
| Originalità | 8 | Illustrazione e rivelazione hanno un’identità. I moduli conservano elementi familiari. |
| Qualità delle animazioni | 8 | Fiocco, coperchio e luce si sviluppano in sequenza. Il parallax è stato evitato per contenere movimento e carico su mobile. |
| Rivelazione | 9 | Il regalo crea attesa e porta direttamente alle informazioni utili. La ripresa dopo l’apertura è immediata. |
| Facilità d’uso | 8 | Inviti e ripresa del modulo richiedono meno passaggi. Il cambio di browser può richiedere di reinserire i dati. |
| Mobile | 8 | Viewport iPhone e Pixel senza scorrimento orizzontale nelle prove. Safari e WhatsApp nativi non sono stati usati. |
| Coerenza grafica | 8 | Fotografie, addobbi, pacco e moduli seguono gli stessi colori e caratteri. |
| Prestazioni | 7 | Caricamento locale misurato con profilo mobile rallentato. Restano da misurare dispositivi, CDN e connessioni reali. |
| Affidabilità funzionale | 7 | Verifiche browser e PostgreSQL isolate. Email, Storage gestito, Vercel Preview e produzione devono essere collaudati. |

## Collaudo

- Chromium desktop, iPhone 13 e Pixel 7 emulati. La suite visuale copre homepage, luci, moduli, link di invito, focus, overflow, ritaglio, reveal e movimento ridotto.
- Il gruppo fittizio usa sei contesti browser separati, PostgREST 14.5 locale e PostgreSQL 17. Email e trasporto dei file sono simulati. Le RPC sono quelle del repository. Il test verifica che richieste concorrenti producano un solo sorteggio, che ogni utente riceva il proprio risultato e che l’organizzatore non acceda alle righe degli abbinamenti.
- Test SQL aggiuntivi coprono 38 configurazioni vincolate, permessi e isolamento, inviti, rollback di combinazioni impossibili, reset e policy foto. Per le policy foto si usa un catalogo Storage simulato, senza chiamare un bucket in rete.
- Build, TypeScript e test unitario passati. Playwright ha superato 13 prove. Le due repliche mobile del test con sei account sono escluse per condividere una sola fixture isolata. npm audit non ha segnalato vulnerabilità di produzione al momento della prova.
- Axe non ha rilevato violazioni WCAG A/AA nei campioni homepage, dialogo invito e dashboard. Nel campione sintetico Pixel 7, con latenza 150 ms, download 1,6 Mb/s e CPU rallentata 4×, LCP circa 2,55 s e 440 KiB di risorse trasferite. Dispositivi, CDN e connessioni reali restano da misurare.

## Passaggi da smartphone

1. Apri **GitHub → Pull requests** e confronta il ramo del redesign con `main`. Mantieni la pull request in bozza fino al collaudo. [Confronta i rami](https://github.com/Duccio999/SecretSanta/compare/main...redesign/sottolalbero-notte-di-natale?expand=1)
2. Nel progetto **secret-santa** su Vercel, apri **Deployments** e cerca il ramo `redesign/sottolalbero-notte-di-natale` con ambiente **Preview**. Quando compare **Ready**, apri **Visit** e prova la homepage, le luci, il gruppo dimostrativo e la rivelazione. [Deployments Vercel](https://vercel.com/duccio999s-projects/secret-santa/deployments)
3. Per collaudare iscrizioni e gruppi reali in Preview, crea o usa un progetto Supabase di prova. Per un progetto nuovo applica tutti e tre i file SQL in ordine. Se il database di prova ha già le prime due migrazioni, applica soltanto `202611300001_reveal_state.sql`.
4. Nelle **Environment Variables** di Vercel imposta le due variabili pubbliche Supabase per **Preview**, preferibilmente limitate a questo ramo. Usa i valori del progetto di prova. Lascia le variabili Production legate al database di produzione. Esegui un nuovo deploy Preview dopo il salvataggio.
5. In Supabase di prova apri **Authentication → URL Configuration**, imposta il **Site URL** di Preview e aggiungi il suo dominio tra i **Redirect URLs** (per esempio `https://<host-preview>/**`). Prova prima da un browser in cui sei autorizzato a vedere la Preview e usa un nuovo link email.
6. Gli indirizzi esterni possono richiedere SMTP dedicato perché il servizio email predefinito Supabase limita i destinatari. Per il collaudo usa sei account e dati propri del progetto di prova. Verifica il ritorno da WhatsApp, il caricamento da galleria e il nuovo accesso al proprio risultato.
7. Applica la nuova migrazione e fai il merge su produzione soltanto dopo il collaudo. Nel progetto reale che ha già le prime due migrazioni esegui unicamente la terza. Mantieni invariato il suo Site URL.

Restano da verificare la consegna email reale, la persistenza Storage gestita, Safari iOS, Chrome Android su dispositivi fisici e il deploy reale. Per un servizio pubblico restano importanti la validazione dei byte dei file caricati, la rimozione degli oggetti Storage dopo cancellazione, l’informativa privacy completa e le quote email. L’app conserva la precedente configurazione di autenticazione e non richiede nuovi servizi per la demo.
