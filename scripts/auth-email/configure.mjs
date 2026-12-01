import { appendFile, readFile } from "node:fs/promises";

const ref = process.env.SUPABASE_PROJECT_REF;
const credential = process.env.SUPABASE_AUTH_MANAGEMENT_TOKEN;
const endpoint = `https://api.supabase.com/v1/projects/${ref}/config/auth`;
const subject = "Il tuo accesso a Sottolalbero";
const templates = ["confirmation", "magic_link"];
const mode = process.env.AUTH_EMAIL_MODE || "inspect";
const notice = (message) => console.log(`::notice::${message}`);

async function authConfig(method, body) {
  const response = await fetch(endpoint, {
    method,
    headers: {
      Authorization: `Bearer ${credential}`,
      ...(body && { "Content-Type": "application/json" }),
    },
    body: body && JSON.stringify(body),
    redirect: "error",
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw Error(`Management API ${method} HTTP ${response.status}.`);
  return method === "GET" ? response.json() : response.body?.cancel();
}

async function main() {
  if (!credential) {
    notice("Accesso Management API assente. Il nuovo collaudo email verrà eseguito dopo aver configurato il token.");
    return;
  }
  if (!/^[a-z0-9]{20}$/.test(ref ?? "") || !credential.startsWith("sbp_fc")) {
    throw Error("Serve un token Supabase con scope limitato al progetto autorizzato.");
  }
  if (!["inspect", "verify", "apply-templates"].includes(mode)) throw Error("Modalità Auth sconosciuta.");

  const before = await authConfig("GET");
  const setting = (key) => Number.isSafeInteger(before[key]) ? before[key] : "non esposto";
  notice(`Parametri Auth produzione: scadenza OTP=${setting("mailer_otp_exp")} s, lunghezza=${setting("mailer_otp_length")}, intervallo email=${setting("smtp_max_frequency")} s, invii email/h=${setting("rate_limit_email_sent")}, richieste OTP/5 min per IP=${setting("rate_limit_otp")}, verifiche/5 min per IP=${setting("rate_limit_verify")}.`);
  const templateVariables = {
    code: /{{\s*\.Token\s*}}/,
    link: /{{\s*\.ConfirmationURL\s*}}/,
  };
  for (const name of templates) {
    const body = before[`mailer_templates_${name}_content`] ?? "";
    const token = templateVariables.code.test(body);
    const link = templateVariables.link.test(body);
    const defaultEnglish = /your sign-in link|confirm your (?:email address|signup)/i.test(
      `${before[`mailer_subjects_${name}`] ?? ""} ${body}`,
    ) && !token;
    notice(`Supabase Auth ${name}: codice=${token}, link=${link}, contenuto inglese predefinito=${defaultEnglish}.`);
  }
  if (before.hook_send_email_enabled !== null && typeof before.hook_send_email_enabled !== "boolean") {
    throw Error("Stato dell’hook Send Email indeterminato nella configurazione restituita.");
  }
  notice(`Configurazione effettiva: hook Send Email=${Boolean(before.hook_send_email_enabled)}, SMTP personalizzato=${Boolean(before.smtp_host)}, conferma email=${before.mailer_autoconfirm === false}.`);
  if (mode === "inspect") return;
  if (before.hook_send_email_enabled) {
    const protocol = typeof before.hook_send_email_uri === "string" && before.hook_send_email_uri.split(":")[0];
    const kind = protocol === "https" ? "HTTPS" : protocol === "pg-functions" ? "PostgreSQL" : "non identificato";
    throw Error(`L’invio è gestito dall’hook Send Email (${kind}). Occorre verificare il modello usato dall’hook.`);
  }

  const html = await readFile(new URL("../../docs/email/accesso.html", import.meta.url), "utf8");
  if (!templateVariables.code.test(html) || !templateVariables.link.test(html)) {
    throw Error("Il modello deve contenere il codice e il link di conferma Supabase.");
  }
  const patch = {};
  for (const name of templates) {
    patch[`mailer_subjects_${name}`] = subject;
    patch[`mailer_templates_${name}_content`] = html;
  }
  if (mode === "apply-templates" && Object.entries(patch).some(([field, value]) => before[field] !== value)) {
    await authConfig("PATCH", patch);
  }
  const after = mode === "apply-templates" ? await authConfig("GET") : before;
  if (Object.entries(patch).some(([field, value]) => after[field] !== value)) {
    throw Error("La lettura successiva non restituisce i due modelli richiesti.");
  }
  const protectedFields = [
    "site_url", "uri_allow_list", "external_email_enabled",
    "external_email_magic_link_disabled", "mailer_autoconfirm",
    "mailer_otp_exp", "mailer_otp_length", "rate_limit_email_sent", "rate_limit_otp",
    "smtp_host", "smtp_port", "smtp_user", "smtp_pass", "smtp_admin_email",
    "smtp_sender_name", "smtp_max_frequency", "hook_send_email_enabled",
    "jwt_exp", "refresh_token_rotation_enabled", "security_refresh_token_reuse_interval",
    "sessions_inactivity_timeout", "sessions_single_per_user", "sessions_timebox",
  ];
  if (protectedFields.some((field) => before[field] !== after[field])) {
    throw Error("Un’impostazione protetta differisce tra i due controlli della configurazione.");
  }
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, "updated=true\n");
  notice(mode === "apply-templates"
    ? "I due modelli italiani risultano salvati nel progetto di produzione. Impostazioni SMTP, URL e protezioni Auth confrontate."
    : "Modelli italiani verificati in sola lettura.");
}

await main().catch((error) => {
  const known = typeof error.message === "string" && /^(Management API (GET|PATCH) HTTP \d{3}\.|Serve un token|Stato dell’hook|L’invio è gestito|Il modello deve|La lettura successiva|Un’impostazione protetta)/.test(error.message);
  console.error(`::error::${known ? error.message : "Impossibile completare l’operazione sulla Management API."}`);
  process.exitCode = 1;
});
