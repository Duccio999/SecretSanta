import { randomBytes } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium, devices, webkit } from 'playwright';

const origin = 'https://secret-santa-navy-gamma.vercel.app';
const ref = process.env.SUPABASE_PROJECT_REF;
if (!/^[a-z0-9]{20}$/.test(ref ?? '')) throw Error('Project ref non valido');
const authOrigin = `https://${ref}.supabase.co`;
const mailboxOrigin = 'https://api.mail.tm';
const marker = `invito-qa-${process.env.GITHUB_RUN_ID}-${process.env.GITHUB_RUN_ATTEMPT}`;
const groupName = `Sottolalbero ${marker}`;
const mailboxes = [];
let fixture;
let apiKey = '';
let browser;
let standalone;
let profile;
let safeFailure;
let phase = 'configurazione';
const notice = (message) => console.log(`::notice::${message}`);

async function checked(url, method = 'GET', body, headers = {}) {
  return fetch(url, { method, headers: { ...headers, ...(body ? {'Content-Type':'application/json'} : {}) },
    body: body ? JSON.stringify(body) : undefined, redirect: 'manual', signal: AbortSignal.timeout(14000) });
}

async function json(url, method, body, headers) {
  const readInbox = url.startsWith(mailboxOrigin + '/messages') && (method === undefined || method === 'GET');
  for (let attempt = 0; ; attempt++) {
    const response = await checked(url, method, body, headers);
    if (response.ok) return response.json();
    if (!readInbox || response.status !== 429 || attempt >= 4) {
      throw Error(`${readInbox ? 'Casella di prova' : 'Servizio'} HTTP ${response.status}`);
    }
    const header = response.headers.get('retry-after');
    const delay = header && /^\d+$/.test(header) ? Number(header) * 1000 : 10_000 * (attempt + 1);
    if (delay > 60_000) throw Error('La casella di prova ha chiesto un’attesa superiore a 60 secondi');
    await sleep(Math.max(2_000, delay));
  }
}

async function locateKey() {
  const html = await (await checked(origin)).text();
  const scripts = [...new Set([...html.matchAll(/<script[^>]+src="(\/_next\/static\/[^"?]+)/g)].map((m) => m[1]))];
  const files = await Promise.all(scripts.map(async (script) => (await checked(origin + script)).text()));
  if (!files.some((file) => file.includes(authOrigin))) throw Error('Backend frontend diverso');
  const found = new Set();
  for (const file of files) {
    for (const key of file.match(/\bsb_publishable_[a-zA-Z0-9_-]+/g) || []) found.add(key);
    for (const token of file.match(/\beyJ[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+/g) || []) {
      try {
        const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
        if (claims.role === 'anon' && claims.ref === ref) found.add(token);
      } catch {}
    }
  }
  for (const key of found) {
    const check = await checked(authOrigin + '/auth/v1/settings', 'GET', undefined, { apikey: key });
    if (check.ok) return key;
  }
  throw Error('Chiave pubblica non individuata');
}

async function mailbox(domain) {
  const address = `santa-qa-${randomBytes(12).toString('hex')}@${domain}`;
  const password = randomBytes(30).toString('base64url');
  const { id } = await json(mailboxOrigin + '/accounts', 'POST', { address, password });
  const { token } = await json(mailboxOrigin + '/token', 'POST', { address, password });
  const box = { id, address, headers: { Authorization: `Bearer ${token}` }, used: new Set() };
  mailboxes.push(box);
  await writeFile(process.env.QA_STATE, JSON.stringify({ marker, emails: [fixture.ownerEmail, ...mailboxes.map(({address})=>address)] }), {mode:0o600});
  return box;
}

async function checkSend(response, kind) {
  const status = typeof response.status === 'function' ? response.status() : response.status;
  if (status < 400) return;
  const body = await response.json().catch(() => ({}));
  const headers = typeof response.headers === 'function' ? response.headers() : Object.fromEntries(response.headers);
  const code = body.error_code || body.code || '';
  const retry = headers['retry-after'] || '';
  safeFailure = `HTTP ${status}, codice=${/^[a-z0-9_]{1,60}$/.test(code) ? code : 'assente'}, Retry-After=${/^\d+$/.test(retry) ? retry + ' s' : 'assente'}`;
  throw Error(`Invio ${kind}: HTTP ${status}`);
}

async function receive(box, target, kind) {
  for (let attempt = 0; attempt < 24; attempt++) {
    const list = await json(mailboxOrigin + '/messages?page=1', 'GET', undefined, box.headers);
    for (const {id} of list['hydra:member'] || []) {
      if (box.used.has(id)) continue;
      box.used.add(id);
      const message = await json(mailboxOrigin + '/messages/' + id, 'GET', undefined, box.headers);
      const html = Array.isArray(message.html) ? message.html.join('\n') : message.html || '';
      const body = [message.text, html].join('\n');
      const buttonLinks = [...html.matchAll(/\bhref\s*=\s*["'](https:\/\/[^"']+)["']/gi)].map(([, item]) => item);
      const textLinks = [...(message.text || '').matchAll(/https:\/\/[^\s<>"']+/g)].map(([item]) => item.replace(/[)\].,]+$/, ''));
      const links = [...buttonLinks, ...textLinks].map((item) => {
        item = item.replace(/&(?:amp|#38|#x26);/gi, '&');
        try { return new URL(item); } catch { return null; }
      });
      const link = links.find((item) => item?.origin === authOrigin && item.pathname === '/auth/v1/verify' && item.searchParams.has('token'));
      if (!link) throw Error(`Email ${kind} priva del link di verifica atteso`);
      const redirect = link.searchParams.get('redirect_to');
      const destination = redirect ? new URL(redirect) : null;
      const expected = new URL(target);
      notice(`Email reale ${kind}: ricevuta, tipo=${link.searchParams.get('type')}, pulsante HTML=${buttonLinks.length > 0}, HTTPS=${destination?.protocol === 'https:'}, percorso corretto=${destination?.pathname === expected.pathname}, destinazione radice=${destination?.pathname === '/'}, template Sottolalbero=${/sottolalbero/i.test(message.subject+' '+body)}.`);
      return { link, destination };
    }
    await sleep(2500);
  }
  throw Error(`Nessun recapito ${kind}`);
}

async function openStandalone() {
  standalone = await webkit.launchPersistentContext(profile, {
    ...devices['iPhone 13'], reducedMotion: 'reduce',
  });
  await standalone.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
  return standalone.pages()[0] || standalone.newPage();
}

try {
  fixture = JSON.parse(await readFile(process.env.QA_GROUP, 'utf8'));
  if (!/^[0-9a-f-]{36}$/.test(fixture.id) || !/^[A-Z0-9]{1,32}$/.test(fixture.invite_code) || !/^santa-qa-[a-f0-9]{24}@example\.test$/.test(fixture.ownerEmail)) throw Error('Fixture inattesa');
  apiKey = await locateKey();
  phase = 'redirect pubblico HTTPS';
  const probe = origin + '/accesso/invito/CODICEQA';
  const probeQuery = new URLSearchParams({ token: randomBytes(28).toString('hex'), type: 'magiclink', redirect_to: probe });
  const probeRes = await checked(`${authOrigin}/auth/v1/verify?${probeQuery}`);
  const probeLocation = new URL(probeRes.headers.get('location'));
  const probeCode = new URLSearchParams(probeLocation.hash.slice(1)).get('error_code');
  probeLocation.hash = '';
  if (probeLocation.href !== probe || probeCode !== 'otp_expired') {
    safeFailure = `HTTP ${probeRes.status}, protocollo ${probeLocation.protocol}, percorso conservato ${probeLocation.pathname === '/accesso/invito/CODICEQA'}`;
    throw Error('Il redirect Auth non coincide');
  }
  notice('Supabase in produzione conserva HTTPS e il percorso del callback.');
  phase = 'casella isolata';
  const domains = await json(mailboxOrigin + '/domains');
  const domain = domains['hydra:member']?.find((entry) => entry.isActive && !entry.isPrivate)?.domain;
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain ?? '')) throw Error('Dominio casella di prova non disponibile');
  const joiner = await mailbox(domain);
  const group = fixture;
  const callback = origin + '/accesso/invito/' + group.invite_code;
  const invite = origin + '/?invito=' + group.invite_code;
  const groupUrl = origin + '/?gruppo=' + group.id;
  phase = 'invito reale richiesto in Chrome';
  browser = await chromium.launch({ executablePath: process.env.QA_CHROME });
  const starter = await browser.newPage({ reducedMotion:'reduce' });
  await starter.goto(invite, {waitUntil:'domcontentloaded'});
  await starter.getByLabel('Nome o soprannome').fill('Partecipante QA');
  await starter.getByRole('button',{name:'Continua con email',exact:true}).click();
  await starter.getByLabel('La tua email').fill(joiner.address);
  // Mark the synthetic account for cleanup without replacing or mocking the Auth request.
  await starter.route(`${authOrigin}/auth/v1/otp?*`, async (route) => {
    const request = route.request();
    if (request.method() !== 'POST') return route.continue();
    if (new URL(request.url()).searchParams.get('redirect_to') !== callback) return route.abort();
    const body = request.postDataJSON();
    if (body.email !== joiner.address) return route.abort();
    return route.continue({ postData: { ...body, data: { ...body.data, qa_invito_run: marker } } });
  });
  const sentResponse = starter.waitForResponse((response) => response.url().startsWith(`${authOrigin}/auth/v1/otp?`) && response.request().method()==='POST');
  await starter.getByRole('button',{name:'Invia il link di accesso',exact:true}).click();
  await checkSend(await sentResponse, 'partecipante');
  await starter.getByRole('heading',{name:'Controlla la tua email.'}).waitFor();
  phase = 'conferma email partecipante in WebKit separato';
  const joinMail = await receive(joiner, callback, 'nuovo partecipante');
  if (joinMail.destination?.href !== callback) throw Error('Invito assente nel messaggio del partecipante');
  profile = await mkdtemp(join(tmpdir(), 'santa-live-webkit-'));
  const joined = await openStandalone();
  await joined.goto(joinMail.link.href, {waitUntil:'domcontentloaded'});
  await joined.getByLabel('Codice d’invito').waitFor({timeout:15000});
  if (await joined.getByLabel('Codice d’invito').inputValue() !== group.invite_code) throw Error('Callback non conservato');
  await joined.getByLabel('Nome o soprannome').fill('Partecipante QA');
  await joined.getByRole('button',{name:'Entra nel gruppo',exact:true}).click();
  await joined.getByRole('heading',{name:groupName}).waitFor({timeout:15000});
  notice('Produzione: invito richiesto in Chrome, email reale confermata in WebKit distinto; nuovo account arrivato al gruppo senza riaprire l’invito originale.');
  phase = 'persistenza in WebKit standalone emulato';
  await joined.waitForFunction(() => Boolean(navigator.serviceWorker?.controller));
  await standalone.close();
  standalone = undefined;
  const reopened = await openStandalone();
  await reopened.goto(groupUrl, {waitUntil:'domcontentloaded'});
  await reopened.getByRole('heading',{name:groupName}).waitFor({timeout:15000});
  if (await reopened.getByLabel('La tua email').count()) throw Error('Accesso richiesto di nuovo');
  await reopened.waitForFunction(() => document.querySelectorAll('.member').length === 2, null, {timeout: 15000});
  notice('Produzione: sessione persistita dopo la completa chiusura e riapertura di WebKit con profilo iPhone e modalità standalone emulata. Due partecipanti, nessun duplicato.');
} catch (error) {
  const safe = safeFailure ? ` (${safeFailure})` : /^((?:Servizio|Casella di prova) HTTP \d+|Invio [^:]+: HTTP \d+|Nessun recapito [a-zà ]+|Config Auth perde il callback)$/.test(error.message) ? ` (${error.message})` : '';
  console.error(`::error::Collaudo live fermato in ${phase}${safe}.`);
  process.exitCode = 1;
} finally {
  await standalone?.close().catch(() => {});
  await browser?.close().catch(() => {});
  if (profile) await rm(profile, { force: true, recursive: true }).catch(() => {});
  for (const box of mailboxes) {
    await checked(mailboxOrigin + `/accounts/${box.id}`, 'DELETE', undefined, box.headers).catch(() => {});
  }
}
