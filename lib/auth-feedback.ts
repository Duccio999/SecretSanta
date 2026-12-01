export type AuthPause = { until: number; local?: boolean };

export type AuthFeedback = {
  message: string;
  expired?: boolean;
  cooldown?: AuthPause & { scope: "project" | "email" | "verification" };
};

export type SendPauses = { project?: AuthPause; emails: Map<string, AuthPause> };
const sendPauseKey = "sottolalbero:send-pauses";

function activePause(value: unknown, now: number): value is AuthPause {
  return Boolean(value && typeof value === "object" && "until" in value &&
    typeof value.until === "number" && Number.isFinite(value.until) && value.until > now);
}

export function readSendPauses(): SendPauses {
  const now = Date.now();
  try {
    const saved = JSON.parse(sessionStorage.getItem(sendPauseKey) || "null");
    const emails = new Map<string, AuthPause>();
    if (Array.isArray(saved?.emails)) {
      for (const entry of saved.emails) {
        if (Array.isArray(entry) && typeof entry[0] === "string" && activePause(entry[1], now))
          emails.set(entry[0], entry[1]);
      }
    }
    return { project: activePause(saved?.project, now) ? saved.project : undefined, emails };
  } catch {
    return { emails: new Map() };
  }
}

export function saveSendPauses(pauses: SendPauses) {
  try {
    const now = Date.now();
    sessionStorage.setItem(sendPauseKey, JSON.stringify({
      project: activePause(pauses.project, now) ? pauses.project : undefined,
      emails: [...pauses.emails].filter(([, pause]) => activePause(pause, now)),
    }));
  } catch {}
}

type Failure = {
  code?: string;
  message?: string;
  status?: number;
  name?: string;
};

export function readRetryAfter(
  header: string | null,
  now = Date.now(),
): number | undefined {
  if (!header?.trim()) return undefined;
  const value = header.trim();
  const until = /^\d+$/.test(value)
    ? now + Number(value) * 1000
    : Date.parse(value);
  return Number.isFinite(until) && until > now ? until : undefined;
}

export function emailCooldownFromEnv(value?: string): number {
  return value &&
    /^\d+$/.test(value) &&
    Number.isSafeInteger(Number(value)) &&
    Number(value) <= 86400
    ? Number(value)
    : 60;
}

export function describeAuthFailure(
  error: unknown,
  retryAt?: number,
  now = Date.now(),
  action: "send" | "verify" | "link" = "link",
): AuthFeedback {
  const info: Failure =
    typeof error === "object" && error !== null ? error : {};
  const code = typeof info.code === "string" ? info.code : "";
  const detail = typeof info.message === "string" ? info.message.trim() : "";
  // GoTrue returns this wording for a resend inside the address-specific interval.
  const seconds = detail.match(
    /^For security purposes, you can only request this after (\d+) seconds?\.?$/i,
  );
  if (seconds && action !== "verify") {
    const until = Math.max(now + Number(seconds[1]) * 1000, retryAt ?? 0);
    return {
      message:
        "Devi attendere prima di chiedere un’altra email per questo indirizzo. Puoi ancora usare il codice dell’ultimo messaggio, se è valido.",
      cooldown: { scope: "email", until },
    };
  }

  const emailLimit =
    code === "over_email_send_rate_limit" ||
    /email rate limit exceeded/i.test(detail);
  if (emailLimit || info.status === 429 || code === "over_request_rate_limit") {
    const pause = retryAt && retryAt > now
      ? { until: retryAt }
      : { until: now + 30_000, local: true };
    if (action === "verify") {
      return {
        message: "Ci sono troppe verifiche ravvicinate. Attendi prima di riprovare con il codice che hai ricevuto.",
        cooldown: { ...pause, scope: "verification" },
      };
    }
    return {
      message: emailLimit
        ? "Gli invii email sono temporaneamente al limite. Puoi ancora usare il codice dell’ultimo messaggio, se è valido."
        : "Ci sono troppe richieste di accesso in questo momento. Attendi prima di richiedere un’altra email.",
      cooldown: { ...pause, scope: "project" },
    };
  }
  if (code === "otp_expired") {
    return {
      expired: true,
      message: action === "verify"
        ? "Codice non valido, scaduto o già usato. Se sono arrivate più email, usa il codice dell’ultima richiesta o chiedine uno nuovo."
        : "Il link è scaduto o è già stato usato. Puoi richiedere una nuova email per continuare.",
    };
  }
  if (
    code === "email_address_invalid" ||
    code === "validation_failed" ||
    code === "bad_json"
  ) {
    return {
      message:
        "Controlla di aver scritto correttamente il tuo indirizzo email e riprova.",
    };
  }
  if (
    code === "email_address_not_authorized" ||
    /email address not authorized/i.test(detail)
  ) {
    return {
      message:
        "L’invio a questo indirizzo non è disponibile. Chiedi aiuto a chi ti ha invitato.",
    };
  }
  if (code === "signup_disabled" || code === "email_provider_disabled") {
    return {
      message:
        "L’accesso via email non è disponibile al momento. Riprova più tardi o chiedi aiuto a chi ti ha invitato.",
    };
  }
  if (code === "provider_disabled" || code === "oauth_provider_not_supported") {
    return {
      message:
        "L’accesso con Google non è disponibile. Puoi entrare via email.",
    };
  }
  if (code === "access_denied" || code === "user_cancelled") {
    return {
      message:
        "L’accesso è stato interrotto. Puoi riprovare o scegliere l’accesso via email.",
    };
  }
  if (code === "captcha_failed") {
    return {
      message:
        "La verifica di sicurezza non è riuscita. Riapri il link d’invito e riprova.",
    };
  }
  if (
    info.name === "AuthRetryableFetchError" ||
    /failed to fetch|network|load failed/i.test(detail)
  ) {
    return {
      message:
        "Non riesco a raggiungere il servizio di accesso. Controlla la connessione e riprova.",
    };
  }
  if (
    code === "unexpected_failure" ||
    code === "email_send_failed" ||
    (info.status ?? 0) >= 500
  ) {
    return {
      message:
        "Il servizio di accesso non è disponibile in questo momento. Riprova più tardi o chiedi aiuto a chi ti ha invitato.",
    };
  }
  return {
    message:
      "Non sono riuscito a completare l’accesso. Riprova o chiedi aiuto a chi ti ha invitato.",
  };
}

export function getAuthCallbackError(url: URL): { code: string } | undefined {
  const fragment = new URLSearchParams(url.hash.slice(1));
  const params =
    fragment.has("error") || fragment.has("error_code")
      ? fragment
      : url.searchParams;
  const code = params.get("error_code") || params.get("error");
  if (!code) return undefined;
  if (params === fragment) url.hash = "";
  for (const field of ["error", "error_description", "error_code"])
    url.searchParams.delete(field);
  return { code };
}
