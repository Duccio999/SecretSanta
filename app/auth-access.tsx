import { ArrowLeft, Mail } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import type { AuthFeedback, AuthPause } from "@/lib/auth-feedback";

type AccessProps = {
  email: string;
  onEmail: (value: string) => void;
  sentEmail?: string;
  sentAt?: number;
  feedback?: AuthFeedback;
  sendPause?: AuthPause;
  verifyPause?: AuthPause;
  pending: "email" | "google" | "verify" | null;
  configured: boolean;
  googleEnabled: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onVerify: (token: string) => void;
  onGoogle: () => void;
  onChangeAddress: () => void;
  onBack?: () => void;
};

function displayTime(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export default function AuthAccess({
  email,
  onEmail,
  sentEmail,
  sentAt,
  feedback,
  sendPause,
  verifyPause,
  pending,
  configured,
  googleEnabled,
  onSubmit,
  onVerify,
  onGoogle,
  onChangeAddress,
  onBack,
}: AccessProps) {
  const [helpOpen, setHelpOpen] = useState(false);
  const [hasCode, setHasCode] = useState(false);
  const [token, setToken] = useState("");
  const enterCode = Boolean(sentEmail) || hasCode;
  const [now, setNow] = useState(Date.now);
  const sendUntil = sendPause?.until ?? 0;
  const verifyUntil = verifyPause?.until ?? 0;
  const sendRemaining = Math.max(0, Math.ceil((sendUntil - now) / 1000));
  const verifyRemaining = Math.max(0, Math.ceil((verifyUntil - now) / 1000));
  const resendOpen = helpOpen || feedback?.expired;

  useEffect(() => setToken(""), [sentAt]);

  useEffect(() => {
    if (!sendUntil && !verifyUntil) return;
    let timer: ReturnType<typeof setTimeout>;
    function update() {
      clearTimeout(timer);
      const current = Date.now();
      setNow(current);
      const next = [sendUntil, verifyUntil].filter((until) => until > current);
      if (next.length) {
        const tick = Math.min(...next.map((until) => (until - current) % 1000 || 1000));
        timer = setTimeout(update, tick);
      }
    }
    update();
    document.addEventListener("visibilitychange", update);
    window.addEventListener("pageshow", update);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", update);
      window.removeEventListener("pageshow", update);
    };
  }, [sendUntil, verifyUntil]);

  const countdown = sendRemaining > 0 && (
    <p className="access-retry">
      {sendPause?.local ? "Attesa prima di ritentare l’invio " : "Puoi richiedere un’altra email tra "}
      <strong>{displayTime(sendRemaining)}</strong>.
    </p>
  );
  const sendTime = sendRemaining > 0 ? ` · ${displayTime(sendRemaining)}` : "";

  return (
    <div className="auth-access">
      <h2>
        {sentEmail ? (
          <>
            Controlla <em>la tua email.</em>
          </>
        ) : (
          <>
            Entra <em>sotto l’albero.</em>
          </>
        )}
      </h2>
      <p role={sentEmail ? "status" : undefined}>
        {sentEmail ? (
          <>
            Abbiamo richiesto un’email per <strong>{sentEmail}</strong>. Se contiene un codice,
            inseriscilo qui. Puoi usare anche il link nel messaggio.
          </>
        ) : (
          "Accedi con l’email, senza password."
        )}
      </p>
      {feedback && (
        <p className="access-feedback" role="alert">
          {feedback.message}
        </p>
      )}
      <form
        onSubmit={(event) => {
          if (!enterCode) return onSubmit(event);
          event.preventDefault();
          onVerify(token);
        }}
        aria-busy={pending === "email" || pending === "verify"}
      >
        {!sentEmail && (
          <label>
            La tua email
            <input
              type="email"
              autoComplete="email"
              required
              disabled={pending !== null}
              value={email}
              onChange={(event) => onEmail(event.target.value)}
              placeholder="tu@esempio.it"
            />
          </label>
        )}
        {enterCode ? (
          <>
            <label>
              Codice di accesso
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                autoCapitalize="none"
                spellCheck={false}
                pattern="[0-9]{6,10}"
                required
                disabled={pending !== null}
                value={token}
                onChange={(event) => setToken(event.target.value.replace(/\D/g, "").slice(0, 10))}
              />
            </label>
            <button className="primary" disabled={!configured || pending !== null || verifyRemaining > 0}>
              {pending === "verify" ? "Verifica in corso…" : "Verifica il codice"}
              {verifyRemaining > 0 && ` · ${displayTime(verifyRemaining)}`}
            </button>
            {!sentEmail && countdown}
          </>
        ) : (
          <>
            {countdown}
            <button className="primary" disabled={!configured || pending !== null || sendRemaining > 0}>
              {pending === "email" ? "Invio in corso…" : `Invia l’email di accesso${sendTime}`} <Mail size={17} />
            </button>
          </>
        )}
      </form>
      {sentEmail && (
        <form onSubmit={(event) => { setHelpOpen(true); onSubmit(event); }} aria-busy={pending === "email"}>
          <p className="access-help">
            Se non trovi il messaggio, controlla Spam o Indesiderata.
          </p>
          {!feedback?.expired && (
            <button type="button" className="text-button" aria-expanded={helpOpen} onClick={() => setHelpOpen(!helpOpen)}>
              {helpOpen ? "Chiudi aiuto per l’email" : "Non trovi l’email?"}
            </button>
          )}
          {countdown}
          {resendOpen && (
            <button className="secondary" disabled={!configured || pending !== null || sendRemaining > 0}>
              {pending === "email" ? "Invio in corso…" : `Invia una nuova email${sendTime}`}
            </button>
          )}
        </form>
      )}
      <div className="access-actions">
        {!sentEmail && configured && (
          <button
            className="text-button"
            disabled={pending !== null}
            onClick={() => {
              setHasCode(!hasCode);
              setToken("");
            }}
          >
            {hasCode ? "Richiedi l’email di accesso" : "Ho già un codice"}
          </button>
        )}
        {sentEmail && (
          <button
            className="text-button"
            disabled={pending !== null}
            onClick={() => {
              setHelpOpen(false);
              setHasCode(false);
              setToken("");
              onChangeAddress();
            }}
          >
            Usa un altro indirizzo
          </button>
        )}
        {onBack && (
          <button
            className="text-button"
            disabled={pending !== null}
            onClick={onBack}
          >
            <ArrowLeft size={16} /> Torna al modulo
          </button>
        )}
      </div>
      {googleEnabled && (
        <button
          className="secondary access-google"
          disabled={pending !== null}
          onClick={onGoogle}
        >
          {pending === "google" ? "Apertura di Google…" : "Continua con Google"}
        </button>
      )}
      {!configured && (
        <p className="access-help">
          L’accesso ai gruppi non è disponibile. Puoi esplorare la demo dalla
          homepage.
        </p>
      )}
    </div>
  );
}
