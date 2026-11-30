import { randomBytes } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright';

const origin = 'https://secret-santa-navy-gamma.vercel.app';
const ref = process.env.SUPABASE_PROJECT_REF;
if (!/^[a-z0-9]{20}$/.test(ref ?? '')) throw Error('Project ref non valido');
const authOrigin = `https://${ref}.supabase.co`;
const mailboxOrigin = 'https://api.mail.tm';
const marker = `invito-qa-${process.env.GITHUB_RUN_ID}-${process.env.GITHUB_RUN_ATTEMPT}`;
const groupName = `Sottolalbero ${marker}`;
const mailboxes = [];
let apiKey = '';
let browser;
let phase = 'configurazione';
const notice = (message) => console.log(`::notice::${message}`);

async function checked(url, method = 'GET', body, headers = {}) {
  return fetch(url, { method, headers: { ...headers, ...(body ? {'Content-Type':'application/json'} : {}) },
    body: body ? JSON.stringify(body) : undefined, redirect: 'manual', signal: AbortSignal.timeout(14000) });
}

async function json(url, method, body, headers) {
  const response = await checked(url, method, body, headers);
  if (!response.ok) throw Error(`HTTP ${response.status}`);
  return response.json();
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
  await writeFile(process.env.QA_STATE, JSON.stringify({ marker, emails: mailboxes.map(({address})=>address) }), {mode:0o600});
  return box;
}

async function sendAndReceive(box, target, kind) {
  const query = new URLSearchParams({ redirect_to: target });
  const request = await checked(`${authOrigin}/auth/v1/otp?${query}`, 'POST', {
    email: box.address, create_user: true, data: { qa_invito_run: marker },
  }, { apikey: apiKey });
  if (!request.ok) {
    const body = await request.json().catch(() => ({}));
    const code = body.error_code || body.code || '';
    const retry = request.headers.get('retry-after') || '';
    notice(`Invio di prova: HTTP ${request.status}, codice=${/^[a-z0-9_]{1,60}$/.test(code) ? code : 'assente'}, Retry-After=${/^\d+$/.test(retry) ? retry + ' s' : 'assente'}.`);
    throw Error(`Invio ${kind}: HTTP ${request.status}`);
  }
  for (let attempt = 0; attempt < 24; attempt++) {
    const list = await json(mailboxOrigin + '/messages?page=1', 'GET', undefined, box.headers);
    for (const {id} of list['hydra:member'] || []) {
      if (box.used.has(id)) continue;
      box.used.add(id);
      const message = await json(mailboxOrigin + '/messages/' + id, 'GET', undefined, box.headers);
      const body = [message.text, ...(message.html || [])].join('\n');
      const links = [...body.replaceAll('&amp;', '&').matchAll(/https:\/\/[^\s<>"']+/g)].map(([item]) => {
        try { return new URL(item); } catch { return null; }
      });
      const link = links.find((item) => item?.origin === authOrigin && item.pathname === '/auth/v1/verify' && item.searchParams.has('token'));
      if (!link) throw Error(`Email ${kind} priva del link di verifica atteso`);
      const redirect = link.searchParams.get('redirect_to');
      const destination = redirect ? new URL(redirect) : null;
      notice(`Email reale ${kind}: ricevuta, tipo=${link.searchParams.get('type')}, host previsto=${destination?.hostname === new URL(origin).hostname}, HTTPS=${destination?.protocol === 'https:'}, destinazione integra=${destination?.href === target}, template Sottolalbero=${/sottolalbero/i.test(message.subject+' '+body)}.`);
      return { link, destination };
    }
    await sleep(2500);
  }
  throw Error(`Nessun recapito ${kind}`);
}

async function consumeLink(link) {
  const response = await checked(link);
  const destination = new URL(response.headers.get('location'));
  const params = new URLSearchParams(destination.hash.slice(1));
  if (!params.has('access_token') || destination.hostname !== new URL(origin).hostname) throw Error('Verifica Auth non riuscita');
  destination.hash = '';
  return { destination, bearer: params.get('access_token') };
}

try {
  apiKey = await locateKey();
  phase = 'caselle isolate';
  const domains = await json(mailboxOrigin + '/domains');
  const domain = domains['hydra:member']?.find((entry) => entry.isActive && !entry.isPrivate)?.domain;
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain ?? '')) throw Error('Dominio casella di prova non disponibile');
  const owner = await mailbox(domain);
  phase = 'email account di prova';
  const probe = origin + '/accesso/invito/CODICEQA';
  const ownerMail = await sendAndReceive(owner, probe, 'conferma account di prova');
  const organiserAuth = await consumeLink(ownerMail.link);
  if (ownerMail.destination?.href !== probe || organiserAuth.destination.href !== probe) {
    notice(`Produzione: login reale riuscito, ritorno a radice=${organiserAuth.destination.pathname === '/'}, codice nel ritorno=${organiserAuth.destination.pathname.endsWith('/CODICEQA')}, HTTPS=${organiserAuth.destination.protocol === 'https:'}.`);
    throw Error('Config Auth perde il callback');
  }
  const joiner = await mailbox(domain);
  phase = 'creazione gruppo di prova';
  const group = await json(authOrigin + '/rest/v1/rpc/create_event', 'POST', {
    event_name: groupName, member_name: 'Organizzatore QA',
    event_date: new Date(Date.now()+30*86400000).toISOString().slice(0,10), event_budget: 20,
  }, { apikey: apiKey, Authorization: `Bearer ${organiserAuth.bearer}` });
  if (!group?.id || !/^[A-Z0-9]{1,32}$/.test(group.invite_code ?? '')) throw Error('Gruppo di prova non creato');
  const callback = origin + '/accesso/invito/' + group.invite_code;
  const invite = origin + '/?invito=' + group.invite_code;
  phase = 'email nuovo partecipante';
  const joinMail = await sendAndReceive(joiner, callback, 'nuovo partecipante');
  if (joinMail.destination?.href !== callback) {
    const actual = await consumeLink(joinMail.link);
    notice(`Produzione: login reale riuscito, ritorno a radice=${actual.destination.pathname === '/'}, codice nel ritorno=${actual.destination.href.includes(group.invite_code)}, HTTPS=${actual.destination?.protocol === 'https:'}.`);
    throw Error('Config Auth perde il callback');
  }
  phase = 'browser produzione e iscrizione';
  browser = await chromium.launch({ executablePath: process.env.QA_CHROME });
  const context = await browser.newContext({ reducedMotion:'reduce' });
  const page = await context.newPage();
  let redirectLost = false;
  page.on('framenavigated', (frame) => {
    if (frame !== page.mainFrame()) return;
    const url = new URL(frame.url());
    if (url.hostname === new URL(origin).hostname && url.hash.includes('access_token') && (url.protocol !== 'https:' || url.pathname === '/')) redirectLost = true;
  });
  await page.goto(joinMail.link.href, {waitUntil:'domcontentloaded'});
  await page.getByLabel('Codice d’invito').waitFor({timeout:12000});
  if (redirectLost || await page.getByLabel('Codice d’invito').inputValue() !== group.invite_code) throw Error('Callback non conservato');
  await page.getByLabel('Nome o soprannome').fill('Partecipante QA');
  await page.getByRole('button',{name:'Entra nel gruppo',exact:true}).click();
  await page.getByRole('heading',{name:groupName}).waitFor({timeout:12000});
  notice('Produzione, Chrome: nuovo account iscritto al gruppo corretto partendo soltanto dall’email.');
  await context.close();
  phase = 'email account già registrato';
  await sleep(63_000);
  const returningMail = await sendAndReceive(joiner, callback, 'account già registrato');
  if (returningMail.destination?.href !== callback) throw Error('Ritorno account esistente perso');
  const returningContext = await browser.newContext({ reducedMotion:'reduce' });
  const returning = await returningContext.newPage();
  await returning.goto(returningMail.link.href, {waitUntil:'domcontentloaded'});
  await returning.getByRole('heading',{name:groupName}).waitFor({timeout:12000});
  await returning.goto(invite, {waitUntil:'domcontentloaded'});
  await returning.getByRole('heading',{name:groupName}).waitFor({timeout:12000});
  const members = await json(authOrigin + '/rest/v1/rpc/group_members', 'POST', {event_id:group.id}, {apikey:apiKey,Authorization:`Bearer ${organiserAuth.bearer}`});
  if (members.length !== 2) throw Error('Partecipanti della fixture inattesi');
  notice('Produzione, Chrome: account esistente ritrova il gruppo in un profilo nuovo; due partecipanti, nessun duplicato.');
} catch (error) {
  const safe = /^(HTTP \d+|Invio [^:]+: HTTP \d+|Nessun recapito [a-zà ]+|Config Auth perde il callback)$/.test(error.message) ? ` (${error.message})` : '';
  console.error(`::error::Collaudo live fermato in ${phase}${safe}.`);
  process.exitCode = 1;
} finally {
  await browser?.close().catch(() => {});
  for (const box of mailboxes) {
    await checked(mailboxOrigin + `/accounts/${box.id}`, 'DELETE', undefined, box.headers).catch(() => {});
  }
}
