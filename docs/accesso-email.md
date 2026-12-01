# Accesso a Sottolalbero

## Diagnosi del limite

La prova pubblicata ha mostrato `email rate limit exceeded` dopo l’invio da un link WhatsApp. L’errore indica un limite di invio. Per individuarne l’origine nel progetto che usa Vercel, apri due schermate in Supabase:

1. **Authentication → Email → SMTP Settings**. Controlla se **Enable custom SMTP** è attivo. Se lo è, annota il solo host.
2. **Authentication → Rate Limits**. Controlla **Rate limit for sending emails** e **Rate limit for sending OTPs**. In **Logs → Auth** cerca `POST /otp` nell’orario dell’errore. Annota stato, codice e numero di richieste. Se esiste già un SMTP, confronta lo stesso intervallo con i log del provider. Un rifiuto Auth prima della comparsa nei log SMTP punta a Supabase. Un rifiuto nei log SMTP punta al provider. Condividi solo codici e conteggi, senza indirizzi, IP, token o link.

Supabase documenta **2 email all’ora per progetto** per il trasporto integrato, con destinatari limitati ai membri del team. Chiariamo le soglie separatamente: il limite email riguarda il progetto, l’endpoint OTP è limitato anche per IP e il reinvio ha un intervallo per indirizzo. Per questo un gruppo sulla stessa rete può incontrare un limite IP pur usando indirizzi diversi. Attivando un SMTP personalizzato, Supabase documenta un limite iniziale di **30 invii all’ora**, modificabile nelle impostazioni. Restano attive le regole di reinvio, scadenza, IP e le quote del provider.

Nel codice, `signInWithOtp` parte solo dall’invio esplicito. Il login usa ancora la sessione persistente standard dell’SDK, il cui rinnovo non invia email. I test verificano una sola richiesta anche con invii sovrapposti. Il client mostra il tempo del server se disponibile e distingue l’intervallo per un indirizzo dal limite generale. In attesa di un’indicazione del server, mostra l’intervallo locale prima di un nuovo tentativo. I dati della bozza rimangono nella scheda e il callback conserva il codice, anche quando si apre l’email in un altro browser. In quel caso può essere necessario compilare di nuovo nome e avatar.

Fonti: [SMTP Supabase](https://supabase.com/docs/guides/auth/auth-smtp) · [Limiti Supabase](https://supabase.com/docs/guides/auth/rate-limits)

## Scelta SMTP

| Provider | Quota gratuita di riferimento | Mittente |
| --- | --- | --- |
| Resend | 3.000 email al mese, 100 al giorno | Per l’uso con amici serve un dominio verificato. Il mittente di prova è limitato. |
| Brevo | 300 email al giorno | Verifica il mittente, autentica il dominio e verifica che il piano del tuo account includa SMTP transazionale. |

Per un gruppo di amici, **Resend è la prima scelta se hai già un dominio**. Brevo è un’alternativa se usi già il servizio o preferisci la sua quota giornaliera. Le cifre sono di riferimento. Dal cloud non ho potuto aprire le pagine dei prezzi, quindi conferma quota, condizioni e costo nel pannello prima di attivare. Il costo del provider può essere **0 €** entro il piano gratuito. Il dominio, se necessario, è separato. Il sottodominio pubblico `vercel.app` non consente di pubblicare i record DNS per il mittente. Se non possiedi un dominio utilizzabile, puoi provare Google in Preview mantenendo l’email prevista per gli utenti quando sarà disponibile un SMTP adatto.

[Prezzi Resend](https://resend.com/pricing) · [Prezzi Brevo](https://www.brevo.com/pricing/) · [Resend con Supabase](https://resend.com/docs/send-with-supabase-smtp) · [Brevo SMTP](https://help.brevo.com/hc/en-us/articles/7924908994450-Send-transactional-emails-using-Brevo-SMTP)

### Da smartphone, campo per campo

- **Resend.** Vai su **Domains → Add Domain**, aggiungi un dominio o sottodominio che controlli e copia nel tuo pannello DNS i record mostrati dal provider. Quando compare **Verified**, vai su **API Keys → Create API key** e scegli **Sending access**, limitato a quel dominio se disponibile.
- **Brevo.** Vai su **Settings → Senders, Domains & Dedicated IPs**, autentica il dominio e verifica il mittente. In **SMTP & API → SMTP** copia il valore **SMTP login** e genera una **SMTP key**. Usa quest’ultima per l’SMTP. La chiave API serve a un’interfaccia diversa.

Apri [Supabase](https://supabase.com/dashboard), seleziona il progetto di prova, vai su **Authentication → Email → SMTP Settings** e attiva **Enable custom SMTP**. Se il menu è nascosto, richiedi il sito desktop dal browser.

| Campo Supabase | Resend | Brevo |
| --- | --- | --- |
| **Sender email address** | Il mittente del dominio verificato, per esempio `accesso@auth.tuodominio.it` | Il mittente verificato in Brevo |
| **Sender name** | `Sottolalbero` | `Sottolalbero` |
| **Host** | `smtp.resend.com` | `smtp-relay.brevo.com` |
| **Port number** | `587` | `587` |
| **Username** | `resend` | Il valore **SMTP login** di Brevo |
| **Password** | La chiave Resend con permesso di invio | La **SMTP key** di Brevo |
| **Minimum interval between emails** | Mantieni il valore attuale per il collaudo | Mantieni il valore attuale per il collaudo |

Tocca **Save** e verifica il limite orario in **Authentication → Rate Limits**. Aumentalo solo se il volume atteso lo richiede, entro la quota del provider. Conferma SPF, DKIM e DMARC seguendo i record del provider, conservando gli altri record legittimi del dominio. Mantieni il limite per indirizzo e per IP. Disattiva il tracciamento dei clic per evitare che il provider riscriva i link di autenticazione. Guarda gli eventi **Delivered**, **Deferred** e **Bounced** durante la prova. L’accettazione da parte del provider non prova che la posta sia arrivata in Posta in arrivo. Le credenziali SMTP vanno solo in Supabase. La modifica SMTP non richiede un nuovo deploy.

## Metodi di accesso

| Metodo | Valutazione |
| --- | --- |
| Magic link + SMTP | Mantiene l’accesso senza password e il recupero da un secondo dispositivo. Resta l’alternativa principale per chi non usa Google. |
| Google | Non consuma invii SMTP ed è rapido per chi ha una sessione Google. Se la webview di WhatsApp blocca OAuth, si può aprire l’invito in Safari o Chrome. |
| OTP via email | Consente di accedere dalla PWA installata inserendo il codice ricevuto per email. Usa lo stesso SMTP, le sue quote e la stessa richiesta di accesso del magic link. |
| Ospite con collegamento | Riduce l’attrito iniziale, ma prima del collegamento non permette di recuperare l’identità se l’utente perde la sessione originaria. |
| Password, passkey o SMS | La password aumenta i passaggi di registrazione e recupero. La passkey richiede progettare bootstrap e recupero. Gli SMS richiedono un fornitore e introducono costi. |

### Google opzionale

1. In Supabase vai su **Authentication → Sign In / Providers → Google** e copia il **Callback URL** mostrato.
2. Nella [console Google Cloud](https://console.cloud.google.com/auth/overview), apri il progetto dedicato. Completa **Google Auth Platform → Branding / Audience** e aggiungi gli account di test se l’app è in **Testing**.
3. In **Clients → Create client → Web application** aggiungi l’origine Vercel con `https://` come **Authorized JavaScript origin**. In **Authorized redirect URI** incolla il callback Supabase, normalmente `https://<project-ref>.supabase.co/auth/v1/callback`.
4. In Supabase copia **Client ID** e **Client Secret** nel pannello Google e abilita il provider. In **Authentication → URL Configuration** autorizza gli indirizzi Vercel effettivamente usati, nel rispettivo progetto Supabase.
5. In Vercel aggiungi `NEXT_PUBLIC_ENABLE_GOOGLE_AUTH=true` a **Preview** e fai **Redeploy**. Prova il login con Google su un nuovo account e su un account già entrato via email con lo stesso indirizzo verificato. Verifica di ritrovare il gruppo e, quando disponibile, il proprio risultato. Il Client Secret resta in Supabase. Abilita il pulsante in Production solo dopo il collaudo.

[Guida Google di Supabase](https://supabase.com/docs/guides/auth/social-login/auth-google)

## Email personalizzata

In **Authentication → Email → Templates**, apri e salva sia **Confirm sign up** per i nuovi utenti, sia **Magic Link** per gli utenti già registrati. Puoi usare [il template completo](email/accesso.html) con oggetto **Il tuo accesso a Sottolalbero**. Per conservare i testi già in uso, aggiungi nel campo **Body** di ciascun modello `<p>Il tuo codice di accesso è <strong>{{ .Token }}</strong>.</p>` e mantieni il link `{{ .ConfirmationURL }}`, che include il ritorno all’invito. Questa configurazione non richiede modifiche a SMTP o RLS. [Codici email Supabase](https://supabase.com/docs/guides/auth/auth-email-passwordless)

Il workflow GitHub **Configurazione e collaudo email Auth** usa il progetto collegato a Vercel. Nell’ambiente protetto `production-db` usa il secret `SUPABASE_AUTH_MANAGEMENT_TOKEN` limitato a SecretSanta. **inspect** legge scadenza, intervallo e quote effettivi. **verify** controlla i modelli in sola lettura e prova il recapito nel gruppo di collaudo. **apply-templates** aggiorna esclusivamente oggetto e corpo di **Confirm sign up** e **Magic Link** e richiede **Read and write** su **Auth config** e **Project settings**. Se è attivo un hook **Send Email**, il workflow si ferma perché l’hook può usare modelli propri. [Permessi dei token Supabase](https://supabase.com/docs/guides/platform/personal-access-tokens)

In produzione, codice e link valgono 60 minuti. Supabase impone 60 secondi tra invii allo stesso indirizzo, 30 email all’ora per il progetto e un ritmo di 30 richieste OTP e 30 verifiche ogni 5 minuti per IP. Dopo un invio riuscito, l’interfaccia attende 60 secondi. Se Supabase risponde con un’attesa esplicita, il contatore usa quel valore. Se manca un tempo valido, applica una pausa locale di 30 secondi. L’invito resta nel percorso e l’attesa di invio sopravvive al ricaricamento nella stessa scheda. [Limiti Supabase](https://supabase.com/docs/guides/auth/rate-limits)

Dall’icona della PWA su iPhone, apri **Accedi**, richiedi l’email, quindi inserisci il codice nella PWA. Se hai già ricevuto il codice, scegli **Ho già un codice** e inserisci anche l’indirizzo a cui è stato spedito. Per collaudare entrambi i modelli, prova con un indirizzo nuovo da un invito e con un indirizzo già registrato. Dopo aver verificato il codice, si può continuare l’iscrizione oppure tornare direttamente al gruppo se si è già membri.

In **Authentication → URL Configuration**, la **Site URL** di produzione deve essere `https://secret-santa-navy-gamma.vercel.app`. Il protocollo conta. Con una Site URL impostata su `http://`, Supabase può scartare il redirect HTTPS e rimandare alla homepage, perdendo l’invito. Il link condiviso resta `/?invito=CODICE`; l’email fa tornare a `/accesso/invito/CODICE`, anche in un browser privo della bozza originale. Mantieni i redirect autorizzati limitati agli ambienti effettivamente usati. [Redirect URL Supabase](https://supabase.com/docs/guides/auth/redirect-urls)

## Anteprima, collaudo, pubblicazione

1. Su [Vercel → Deployments](https://vercel.com/duccio999s-projects/secret-santa/deployments), filtra il ramo `redesign/sottolalbero-notte-di-natale` e apri **Visit** sul deployment **Preview** che risulta **Ready**. Mantieni le due variabili Supabase esistenti in **Production** e usa un progetto di prova in **Preview**.
2. Le due nuove variabili pubbliche sono facoltative. `NEXT_PUBLIC_ENABLE_GOOGLE_AUTH` abilita il pulsante solo con `true`. `NEXT_PUBLIC_AUTH_EMAIL_COOLDOWN_SECONDS` imposta l’intervallo dopo un invio riuscito. Il valore predefinito è 60 secondi. Imposta un altro valore solo per rispecchiare l’intervallo effettivo del progetto. Per applicarle fai **Redeploy** dell’ambiente in cui le hai salvate.
3. Questa correzione non aggiunge migrazioni. Sul ramo completo, se nel database ci sono già le prime due migrazioni, applica soltanto `202611300001_reveal_state.sql`, se manca. Su un progetto di prova nuovo applica tutti e tre i file in ordine.
4. Con sei indirizzi di prova consenzienti, apri da WhatsApp lo stesso invito, richiedi i link in un breve intervallo e verifica arrivo, iscrizione e ritorno al gruppo. Prova una foto caricata sul bucket reale. Poi avvia l’estrazione, verifica i risultati privati e accedi da un secondo dispositivo. Raccogli tempi, codici e conteggi per diagnosticare eventuali errori.
5. I test automatici hanno usato Vercel soltanto come destinazione del tentativo di verifica. Auth, callback email, Google e trasporto Storage sono simulati nel collaudo locale. PostgREST e PostgreSQL locali esercitano le RPC e il gruppo di sei persone. Il proxy Cloud blocca il deployment pubblico e l’API GitHub. Finché il test reale resta da fare, mantieni la pull request in bozza e la versione di produzione com’è.

Dopo il collaudo, applica la migrazione del redesign se necessaria nel progetto di produzione, fai il merge, verifica la build Production su Vercel e prova da un nuovo link sul dominio stabile. I gruppi esistenti restano nello stesso database.
