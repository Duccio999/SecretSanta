import { randomBytes } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";

const origin = "https://secret-santa-navy-gamma.vercel.app";
const ref = process.env.SUPABASE_PROJECT_REF;
if (!/^[a-z0-9]{20}$/.test(ref ?? "")) throw Error("Progetto Supabase non valido");
const authOrigin = `https://${ref}.supabase.co`;
const mailboxOrigin = "https://api.mail.tm";
const marker = `invito-qa-${process.env.GITHUB_RUN_ID}-${process.env.GITHUB_RUN_ATTEMPT}`;
let phase = "progetto pubblico";
let mailboxId;
let mailboxHeaders;
let httpStatus;

async function request(url, method = "GET", headers = {}, body) {
  const response = await fetch(url, {
    method,
    headers: body ? { ...headers, "Content-Type": "application/json" } : headers,
    body: body && JSON.stringify(body),
    redirect: "error",
    signal: AbortSignal.timeout(14000),
  });
  httpStatus = response.status;
  if (!response.ok) throw Error("Richiesta non riuscita");
  return response;
}

async function json(url, method, headers, body) {
  return (await request(url, method, headers, body)).json();
}

async function publishedKey() {
  const html = await (await request(origin)).text();
  const scripts = [...new Set([...html.matchAll(/<script[^>]+src="(\/_next\/static\/[^"?]+)/g)].map((hit) => hit[1]))];
  const files = await Promise.all(scripts.map(async (path) => (await request(origin + path)).text()));
  if (!files.some((file) => file.includes(authOrigin))) throw Error("Bundle con progetto Supabase non trovato");
  const keys = new Set();
  for (const file of files) {
    for (const key of file.match(/\bsb_publishable_[a-zA-Z0-9_-]+/g) || []) keys.add(key);
    for (const token of file.match(/\beyJ[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+/g) || []) {
      try {
        const claims = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());
        if (claims.role === "anon" && claims.ref === ref) keys.add(token);
      } catch {}
    }
  }
  for (const key of keys) {
    try {
      await request(authOrigin + "/auth/v1/settings", "GET", { apikey: key });
      return key;
    } catch {}
  }
  throw Error("Chiave pubblica non disponibile");
}

async function receiveCode() {
  for (let attempt = 0; attempt < 20; attempt++) {
    let list;
    try {
      list = await json(mailboxOrigin + "/messages?page=1", "GET", mailboxHeaders);
    } catch (error) {
      if (httpStatus !== 429) throw error;
      await sleep(5000);
      continue;
    }
    for (const { id } of list["hydra:member"] ?? []) {
      const email = await json(mailboxOrigin + "/messages/" + id, "GET", mailboxHeaders);
      if (email.subject !== "Il tuo accesso a Sottolalbero") continue;
      const html = Array.isArray(email.html) ? email.html.join("\n") : email.html || "";
      const otp = html.match(/<strong\b[^>]*>\s*([0-9]{6,10})\s*<\/strong>/i)?.[1];
      if (otp) return otp;
    }
    await sleep(2500);
  }
  throw Error("OTP non ricevuto");
}

try {
  const apikey = await publishedKey();
  phase = "casella privata di prova";
  const domains = await json(mailboxOrigin + "/domains");
  const domain = domains["hydra:member"]?.find((item) => item.isActive && !item.isPrivate)?.domain;
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain ?? "")) throw Error("Dominio assente");
  const address = `santa-qa-${randomBytes(12).toString("hex")}@${domain}`;
  const password = randomBytes(30).toString("base64url");
  ({ id: mailboxId } = await json(mailboxOrigin + "/accounts", "POST", {}, { address, password }));
  const { token } = await json(mailboxOrigin + "/token", "POST", {}, { address, password });
  mailboxHeaders = { Authorization: `Bearer ${token}` };
  await writeFile(process.env.RESET_QA_STATE, JSON.stringify({ marker, addresses: [address] }), { mode: 0o600 });

  phase = "creazione nuovo account e invio OTP";
  await request(`${authOrigin}/auth/v1/otp?${new URLSearchParams({ redirect_to: origin + "/" })}`,
    "POST", { apikey }, { email: address, create_user: true, data: { qa_invito_run: marker } });
  phase = "recapito e verifica del codice reale";
  const otp = await receiveCode();
  const session = await json(authOrigin + "/auth/v1/verify", "POST", { apikey }, {
    email: address, token: otp, type: "email",
  });
  if (!session.access_token || !session.user?.id || session.user.email !== address) throw Error("Sessione non verificata");
  console.log("::notice::Dopo il reset è stato creato un nuovo account in produzione e verificato tramite OTP ricevuto via email.");

  phase = "creazione gruppo con il nuovo account";
  const headers = { apikey, Authorization: `Bearer ${session.access_token}` };
  const groupName = `Sottolalbero ${marker}`;
  const group = await json(authOrigin + "/rest/v1/rpc/create_event", "POST", headers, {
    event_name: groupName,
    member_name: "Organizzatore QA",
    event_date: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
    event_budget: 20,
  });
  if (group.name !== groupName || group.organizer_id !== session.user.id ||
      !group.id || !/^[A-Z0-9]{1,32}$/.test(group.invite_code ?? "")) throw Error("Gruppo di prova non valido");
  const members = await json(authOrigin + "/rest/v1/rpc/group_members", "POST", headers, { event_id: group.id });
  if (members.length !== 1 || members[0].user_id !== session.user.id) throw Error("Gruppo non leggibile");
  console.log("::notice::Il nuovo account ha creato e riletto il proprio gruppo tramite le API pubbliche dell’app.");
} catch {
  console.error(`::error::Collaudo dopo il reset interrotto nella fase ${phase}${httpStatus ? ` (ultimo HTTP ${httpStatus})` : ""}.`);
  process.exitCode = 1;
} finally {
  if (mailboxId && mailboxHeaders) {
    await request(mailboxOrigin + `/accounts/${mailboxId}`, "DELETE", mailboxHeaders).catch(() => {});
  }
}
