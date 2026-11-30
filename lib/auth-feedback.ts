export type AuthFeedback = {
  message: string;
  cooldown?: { scope: "project" | "email"; until: number };
};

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
    : 0;
}

export function describeAuthFailure(
  error: unknown,
  retryAt?: number,
  now = Date.now(),
): AuthFeedback {
  const info: Failure =
    typeof error === "object" && error !== null ? error : {};
  const code = typeof info.code === "string" ? info.code : "";
  const detail = typeof info.message === "string" ? info.message : "";
  // GoTrue returns this wording for a resend inside the address-specific interval.
  const seconds = detail.match(
    /^For security purposes, you can only request this after (\d+) seconds?\.?$/i,
  );
  if (seconds) {
    const until = Math.max(now + Number(seconds[1]) * 1000, retryAt ?? 0);
    return {
      message:
        "Hai già richiesto un’email per questo indirizzo. Controlla il messaggio precedente, anche nello spam.",
      cooldown: { scope: "email", until },
    };
  }

  if (
    code === "over_email_send_rate_limit" ||
    /email rate limit exceeded/i.test(detail)
  ) {
    return {
      message:
        "Gli invii email sono temporaneamente al limite. Puoi usare il codice o il link già ricevuto, oppure riprovare più tardi.",
      cooldown: retryAt ? { scope: "project", until: retryAt } : undefined,
    };
  }
  if (info.status === 429 || code === "over_request_rate_limit") {
    return {
      message:
        "Ci sono troppe richieste di accesso in questo momento. Usa il codice o il link già ricevuto oppure riprova più tardi.",
      cooldown: retryAt ? { scope: "project", until: retryAt } : undefined,
    };
  }
  if (code === "otp_expired") {
    return {
      message:
        "Il link è scaduto o è già stato usato. Chiedine uno nuovo per continuare.",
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
