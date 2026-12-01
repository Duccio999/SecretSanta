import { randomBytes } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium, devices, webkit } from 'playwright';
import { expect } from '@playwright/test';

const origin = 'https://secret-santa-navy-gamma.vercel.app';
const ref = process.env.SUPABASE_PROJECT_REF;
if (!/^[a-z0-9]{20}$/.test(ref ?? '')) throw Error('Project ref non valido');
const authOrigin = `https://${ref}.supabase.co`;
const mailboxOrigin = 'https://api.mail.tm';
const marker = `invito-qa-${process.env.GITHUB_RUN_ID}-${process.env.GITHUB_RUN_ATTEMPT}`;
const groupName = `Sottolalbero ${marker}`;
const browserType = process.env.QA_CHROME ? chromium : webkit;
const launchOptions = process.env.QA_CHROME ? { executablePath: process.env.QA_CHROME } : {};
const browserName = process.env.QA_CHROME ? 'Chrome' : 'WebKit';
const mailboxes = [];
let fixture;
let apiKey = '';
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

async function receive(box, target, kind, expectedType) {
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
      const destination = new URL(link.searchParams.get('redirect_to') || origin);
      const htmlText = html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ');
      const code = html.match(/<strong\b[^>]*>\s*([0-9]{6,10})\s*<\/strong>/i)?.[1]
        || htmlText.match(/(?:codice(?: di (?:accesso|verifica))?(?: è)?|verification code|enter this code)\s*[:–-]?\s*([0-9]{6,10})\b/i)?.[1];
      const englishDefault = /your sign-in link|confirm your (?:email address|signup)/i.test(message.subject+' '+body);
      const branded = message.subject === 'Il tuo accesso a Sottolalbero' && /Usi l’app installata/i.test(htmlText);
      const type = link.searchParams.get('type');
      notice(`Email reale ${kind}: tipo atteso=${type === expectedType}, testo inglese predefinito=${englishDefault}, istruzioni Sottolalbero=${branded}, codice numerico=${Boolean(code)}, ritorno all’invito=${destination.href === target}.`);
      if (type !== expectedType) throw Error(`Il messaggio ricevuto non usa il tipo Auth atteso: ${expectedType}`);
      return { link, destination, code, branded };
    }
    await sleep(2500);
  }
  throw Error(`Nessun recapito ${kind}`);
}

async function openStandalone(device = 'iPhone 13') {
  const android = device === 'Pixel 7';
  standalone = await (android ? chromium : browserType).launchPersistentContext(profile, {
    ...(android ? { executablePath: process.env.QA_ANDROID_CHROME } : launchOptions),
    ...devices[device], reducedMotion: 'reduce',
  });
  await standalone.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
  return standalone.pages()[0] || standalone.newPage();
}

async function requestFromInvite(page, box, invite, callback, markAccount) {
  await openInviteAccess(page, box, invite);
  if (markAccount) {
    const response = await checked(`${authOrigin}/auth/v1/otp?${new URLSearchParams({ redirect_to: callback })}`, 'POST', {
      email: box.address, create_user: true, data: { qa_invito_run: marker },
    }, { apikey: apiKey });
    await checkSend(response, 'nuovo account');
    const sentAt = Date.now();
    await checkRealSendLimit(page, box);
    return sentAt;
  }
  const sentResponse = page.waitForResponse(isEmailRequest);
  await page.getByRole('button',{name:'Invia l’email di accesso',exact:true}).click();
  await checkSend(await sentResponse, 'account esistente');
  await page.getByRole('heading',{name:'Controlla la tua email.'}).waitFor();
  await page.getByRole('button',{name:'Non trovi l’email?'}).click();
  await expect(page.getByRole('button',{name:/Invia una nuova email · (?:1:00|0:5\d)/})).toBeDisabled();
  return Date.now();
}

async function openInviteAccess(page, box, invite) {
  await page.goto(invite, {waitUntil:'domcontentloaded'});
  await page.getByLabel('Nome o soprannome').fill('Partecipante QA');
  await page.getByRole('button',{name:'Continua con email',exact:true}).click();
  await page.getByLabel('La tua email').fill(box.address);
}

function isEmailRequest(response) {
  return response.url().startsWith(`${authOrigin}/auth/v1/otp?`) && response.request().method() === 'POST';
}

async function checkRealSendLimit(page, box) {
  // The initial API request marked the synthetic account. One early send from the
  // browser reproduces a real 429 without replacing the available code.
  const limited = page.waitForResponse(isEmailRequest);
  await page.getByRole('button',{name:'Invia l’email di accesso',exact:true}).click();
  const response = await limited;
  if (response.status() !== 429) throw Error(`Il reinvio anticipato ha risposto HTTP ${response.status()}`);
  const body = await response.json();
  const offered = (body.message || body.msg || '').match(/only request this after (\d+) seconds?/i);
  if (!offered) throw Error('Il 429 non riporta il tempo di attesa per indirizzo');
  const button = page.getByRole('button',{name:/Invia l’email di accesso ·/});
  await expect(button).toBeDisabled();
  const shown = (await button.innerText()).match(/(\d+):(\d{2})/);
  const seconds = Number(offered[1]);
  const remaining = shown ? Number(shown[1]) * 60 + Number(shown[2]) : -1;
  if (remaining < seconds - 2 || remaining > seconds + 1) throw Error('Il tempo mostrato diverge dal 429');
  await expect(page.getByRole('alert').filter({hasText:'Devi attendere prima di chiedere un’altra email'})).toBeVisible();
  let duplicate = false;
  const watch = (request) => { if (request.method() === 'POST' && request.url().startsWith(`${authOrigin}/auth/v1/otp?`)) duplicate = true; };
  page.on('request', watch);
  await page.locator('.auth-access form').evaluate((form) => form.requestSubmit());
  await sleep(250);
  page.off('request', watch);
  if (duplicate) throw Error('Il form ha inviato una richiesta durante l’attesa');
  await page.reload({waitUntil:'domcontentloaded'});
  await page.getByRole('button',{name:'Continua con email',exact:true}).click();
  await page.getByLabel('La tua email').fill(box.address);
  await expect(button).toBeDisabled();
  await page.getByRole('button',{name:'Ho già un codice',exact:true}).click();
  notice(`Produzione: 429 reale con ${seconds} s di attesa, contatore coerente, invii ripetuti bloccati, pausa e invito conservati al ricaricamento.`);
}

async function verifyInPwa(page, code) {
  const verified = page.waitForResponse((response) =>
    response.url() === `${authOrigin}/auth/v1/verify` && response.request().method() === 'POST');
  await page.getByLabel('Codice di accesso').fill(code);
  await page.getByRole('button',{name:'Verifica il codice',exact:true}).click();
  const response = await verified;
  if (!response.ok()) throw Error(`Verifica OTP HTTP ${response.status()}`);
}

async function waitResend(sentAt) {
  await sleep(Math.max(0, sentAt + 63_000 - Date.now()));
}

try {
  fixture = JSON.parse(await readFile(process.env.QA_GROUP, 'utf8'));
  if (!/^[0-9a-f-]{36}$/.test(fixture.id) || !/^[A-Z0-9]{1,32}$/.test(fixture.invite_code) || !/^santa-qa-[a-f0-9]{24}@example\.test$/.test(fixture.ownerEmail)) throw Error('Fixture inattesa');
  apiKey = await locateKey();
  const settings = await json(authOrigin + '/auth/v1/settings', 'GET', undefined, { apikey: apiKey });
  notice(`GoTrue pubblico: conferma email attiva=${settings.mailer_autoconfirm === false}, provider email=${settings.external?.email === true}.`);
  notice(`Browser del collaudo: ${browserName}, profilo iPhone in modalità standalone emulata.`);
  phase = 'casella isolata';
  const domains = await json(mailboxOrigin + '/domains');
  const domain = domains['hydra:member']?.find((entry) => entry.isActive && !entry.isPrivate)?.domain;
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain ?? '')) throw Error('Dominio casella di prova non disponibile');
  const box = await mailbox(domain);
  const callback = origin + '/accesso/invito/' + fixture.invite_code;
  const invite = origin + '/?invito=' + fixture.invite_code;
  const groupUrl = origin + '/?gruppo=' + fixture.id;
  profile = await mkdtemp(join(tmpdir(), 'santa-live-webkit-'));
  const joined = await openStandalone();
  phase = 'email di produzione per un nuovo utente';
  const firstSend = await requestFromInvite(joined, box, invite, callback, true);
  const signup = await receive(box, callback, 'nuovo utente', 'signup');
  if (signup.destination.href !== callback) throw Error('Il ritorno all’invito è assente nella prima email');
  if (signup.code) {
    phase = 'verifica OTP del nuovo utente';
    await verifyInPwa(joined, signup.code);
    if (await joined.getByLabel('Nome o soprannome').inputValue() !== 'Partecipante QA') {
      throw Error('Bozza di partecipazione persa');
    }
  } else {
    phase = 'link del nuovo utente senza codice';
    await joined.goto(signup.link.href, {waitUntil:'domcontentloaded'});
    await joined.getByLabel('Nome o soprannome').fill('Partecipante QA');
  }
  if (await joined.getByLabel('Codice d’invito').inputValue() !== fixture.invite_code) {
    throw Error('Codice di invito perso');
  }
  await joined.getByRole('button',{name:'Entra nel gruppo',exact:true}).click();
  await joined.getByRole('heading',{name:groupName}).waitFor({timeout:15000});
  if (signup.code) notice('Produzione: OTP del nuovo utente accettato, invito e bozza conservati nell’app standalone emulata.');

  phase = 'persistenza nella modalità standalone emulata';
  await standalone.close();
  standalone = undefined;
  const reopened = await openStandalone();
  await reopened.goto(groupUrl, {waitUntil:'domcontentloaded'});
  await reopened.getByRole('heading',{name:groupName}).waitFor({timeout:15000});
  await reopened.waitForFunction(() => document.querySelectorAll('.member').length === 2, null, {timeout: 15000});
  notice(`Produzione: gruppo e sessione ritrovati alla riapertura di ${browserName} con profilo iPhone.`);

  phase = 'email di produzione per lo stesso account già registrato';
  await waitResend(firstSend);
  const returningProfile = await mkdtemp(join(tmpdir(), 'santa-live-webkit-'));
  await standalone.close();
  standalone = undefined;
  await rm(profile, { recursive:true, force:true });
  profile = returningProfile;
  const returning = await openStandalone('Pixel 7');
  if (signup.code) {
    phase = 'messaggio di un codice già usato su Chrome con profilo Android';
    await openInviteAccess(returning, box, invite);
    await returning.getByRole('button',{name:'Ho già un codice',exact:true}).click();
    await returning.getByLabel('Codice di accesso').fill(signup.code);
    await returning.getByRole('button',{name:'Verifica il codice',exact:true}).click();
    await expect(returning.getByRole('alert').filter({hasText:'Codice non valido, scaduto o già usato'})).toBeVisible();
    notice('Produzione: un codice già usato mostra il messaggio di scadenza o uso precedente, distinto dal limite di invio.');
  }
  phase = 'email di produzione per lo stesso account già registrato';
  const secondSend = await requestFromInvite(returning, box, invite, callback, false);
  const existing = await receive(box, callback, 'account già registrato', 'magiclink');
  if (existing.destination.href !== callback) throw Error('Il ritorno all’invito è assente nella seconda email');
  if (!existing.code || !signup.code) {
    safeFailure = `nuovo utente OTP=${Boolean(signup.code)}, account esistente OTP=${Boolean(existing.code)}`;
    throw Error('Recapito senza codice');
  }
  phase = 'verifica OTP dell’account già registrato';
  await verifyInPwa(returning, existing.code);
  await returning.getByRole('heading',{name:groupName}).waitFor({timeout:15000});
  await returning.waitForFunction(() => document.querySelectorAll('.member').length === 2, null, {timeout:15000});
  notice('Produzione: OTP di un account già registrato accettato da Chrome con profilo Android. Ritorno diretto allo stesso gruppo, senza duplicati.');
  if (!signup.branded || !existing.branded) throw Error('Il modello italiano richiesto non è quello consegnato');

  phase = 'link email di produzione in un browser senza sessione';
  await waitResend(secondSend);
  await standalone.close();
  standalone = undefined;
  await rm(profile, { recursive:true, force:true });
  profile = await mkdtemp(join(tmpdir(), 'santa-live-webkit-'));
  const fromLink = await openStandalone();
  await requestFromInvite(fromLink, box, invite, callback, false);
  const emailWithLink = await receive(box, callback, 'controllo del link', 'magiclink');
  if (emailWithLink.destination.href !== callback) throw Error('Il ritorno del link è cambiato');
  const separateBrowser = await browserType.launch(launchOptions);
  try {
    const page = await separateBrowser.newPage({ ...devices['iPhone 13'], reducedMotion:'reduce' });
    await page.goto(emailWithLink.link.href, {waitUntil:'domcontentloaded'});
    await page.getByRole('heading',{name:groupName}).waitFor({timeout:15000});
    const reopenedLink = await separateBrowser.newPage({ ...devices['iPhone 13'], reducedMotion:'reduce' });
    await reopenedLink.goto(emailWithLink.link.href, {waitUntil:'domcontentloaded'});
    await expect(reopenedLink.getByRole('alert').filter({hasText:'Il link è scaduto o è già stato usato'})).toBeVisible();
    await expect(reopenedLink).toHaveURL(callback);
    await reopenedLink.getByRole('button',{name:'Torna al modulo'}).click();
    await expect(reopenedLink.getByLabel('Codice d’invito')).toHaveValue(fixture.invite_code);
  } finally {
    await separateBrowser.close();
  }
  notice('Produzione: anche il link reale nell’email italiana apre il gruppo da un browser separato.');
} catch (error) {
  const safe = safeFailure || (/^(?:(?:Servizio|Casella di prova|Verifica OTP) HTTP \d+|Nessun recapito [a-zà ]+|Il modello italiano richiesto non è quello consegnato)$/.test(error.message) ? error.message : '');
  console.error(`::error::Collaudo live fermato in ${phase}${safe ? ` (${safe})` : ''}.`);
  process.exitCode = 1;
} finally {
  await standalone?.close().catch(() => {});
  if (profile) await rm(profile, { force: true, recursive: true }).catch(() => {});
  for (const box of mailboxes) {
    await checked(mailboxOrigin + `/accounts/${box.id}`, 'DELETE', undefined, box.headers).catch(() => {});
  }
}
