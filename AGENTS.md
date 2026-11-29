<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Sottolalbero in Codex Cloud

- Usa il checkout dedicato `/workspace/SecretSanta` e un branch da `main` per le modifiche da rivedere. Verifica il ramo remoto e il deployment di anteprima prima di proporre un merge. I processi non sopravvivono al ripristino dell’ambiente.
- Usa Node 24, il lockfile e `npm ci --cache /workspace/.npm-cache`. Avvia con `npm run dev`. Per Playwright esegui prima `npm run build`. L’ambiente usa Chromium di sistema e i viewport mobile sono emulati.
- La homepage e la demo funzionano senza Supabase. Per QA del backend usa dati fittizi in un progetto separato o il PostgreSQL isolato descritto nel README. Non eseguire operazioni di test sui gruppi reali.
- Mantieni autorizzazione e assegnazione nel database. I componenti visivi e il browser ricevono solo il risultato autorizzato per la sessione corrente. Usa nuove migrazioni additive per progetti Supabase già esistenti.
- L’illustrazione natalizia è originale. I font self-hosted sono in `public/fonts` con le rispettive licenze. Rispetta `prefers-reduced-motion` nelle nuove animazioni.
- Le chiavi `NEXT_PUBLIC_*` sono pubbliche e incluse nel bundle Next.js. Nessuna chiave privilegiata va nel frontend, nel repository o nelle schermate.
