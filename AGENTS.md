<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Sottolalbero in Codex Cloud

- Usa il checkout dedicato `/workspace/SecretSanta`. All’inizio controlla lo stato locale e ottieni la versione più recente di `main` dal remoto. Parti da quel commit e preserva le modifiche locali dell’utente. I processi non sopravvivono al ripristino dell’ambiente.
- L’utente ha autorizzato sviluppo e pubblicazione autonoma su questo repository. Dopo build e test funzionali, di sicurezza e regressione riusciti, integra su `main` con i permessi disponibili. È consentito un push diretto senza forzatura. Ricontrolla il remoto prima del push e rispetta le protezioni del ramo; usa una PR se è il flusso obbligatorio.
- Il collegamento GitHub–Vercel pubblica `main` su `https://secret-santa-navy-gamma.vercel.app/`. Mantieni il dominio. Il workflow **Verifica produzione** riscontra il commit su quell’URL con un controllo HTTP privo di credenziali. Su Vercel lascia attivo l’accesso alle System Environment Variables, che include `VERCEL_GIT_COMMIT_SHA`. Se l’integrazione ufficiale Vercel è disponibile, controlla anche lo stato del deployment. Un push riuscito indica l’avvio, non la pubblicazione verificata.
- Per migrazioni di produzione verifica prima lo schema, collauda l’SQL su un progetto isolato e applicalo soltanto con un accesso autorizzato al progetto SecretSanta, senza perdita di dati né modifica delle protezioni. Conserva eventuali credenziali soltanto in un’integrazione ufficiale o in un ambiente protetto. Chiedi intervento all’utente solo se manca un’autorizzazione, una configurazione necessaria o un’approvazione per un’azione irreversibile.
- A fine intervento riporta problema, modifica, test, commit e stato del deploy. Distingui esito HTTP, stato Vercel e collaudo dei flussi autenticati. Non modificare altri progetti o acquistare servizi.
- Usa Node 24, il lockfile e `npm ci --cache /workspace/.npm-cache`. Avvia con `npm run dev`. Per Playwright esegui prima `npm run build`. L’ambiente usa Chromium di sistema e i viewport mobile sono emulati.
- La homepage e la demo funzionano senza Supabase. Per QA del backend usa dati fittizi in un progetto separato o il PostgreSQL isolato descritto nel README. Non eseguire operazioni di test sui gruppi reali.
- Mantieni autorizzazione e assegnazione nel database. I componenti visivi e il browser ricevono solo il risultato autorizzato per la sessione corrente. Usa nuove migrazioni additive per progetti Supabase già esistenti.
- L’illustrazione natalizia è originale. I font self-hosted sono in `public/fonts` con le rispettive licenze. Rispetta `prefers-reduced-motion` nelle nuove animazioni.
- Le chiavi `NEXT_PUBLIC_*` sono pubbliche e incluse nel bundle Next.js. Nessuna chiave privilegiata va nel frontend, nel repository o nelle schermate.

### Migrazioni automatiche Supabase

- Usa l’ambiente GitHub `production-db` limitato a `main` e al progetto SecretSanta. La procedura iniziale e i controlli sono in [docs/migrazioni-supabase.md](docs/migrazioni-supabase.md). Mantieni la password DB in un environment secret, mai in chat, Vercel o nel repository.
- Usa **Migrazioni Supabase SecretSanta** per ispezionare la produzione e applicare le sole revisioni già collaudate. Verifica l’esito effettivo, non inferire l’esecuzione dal push. Un workflow senza connessione è saltato. Un controllo in sola lettura non applica SQL.
- Se SQL Editor e registro CLI divergono, verifica lo schema reale. Non rieseguire le migrazioni storiche sul database popolato e non riparare il registro per supposizione. Ogni nuova revisione automatica richiede un hash controllato e verifiche esplicite prima e dopo. Ferma le alterazioni distruttive in attesa di approvazione.
- Per nuove dipendenze di schema, invia prima la migrazione compatibile, attendi il controllo positivo, poi invia la modifica applicativa. Conserva invariati RLS, autorizzazioni e dati esistenti.
