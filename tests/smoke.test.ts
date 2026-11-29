import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
test('no privileged key exposed in client',()=>{const client=readFileSync('lib/supabase.ts','utf8')+readFileSync('app/page.tsx','utf8');assert.equal(/SERVICE_ROLE|service_role/.test(client),false)});
