import { ArrowLeft, Mail } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";

type AccessProps = {
  email: string;
  onEmail: (value: string) => void;
  sentEmail?: string;
  feedback?: string;
  retryAt?: number;
  pending: "email" | "google" | "verify" | null;
  configured: boolean;
  googleEnabled: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onVerify: (token: string) => void;
  onGoogle: () => void;
  onChangeAddress: () => void;
  onBack?: () => void;
};

export default function AuthAccess({
  email,
  onEmail,
  sentEmail,
  feedback,
  retryAt,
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
  const [now, setNow] = useState(() => Date.now());
  const remaining = Math.max(0, Math.ceil(((retryAt ?? 0) - now) / 1000));

  useEffect(() => {
    if (!retryAt) return;
    const update = () => setNow(Date.now());
    update();
    if (retryAt <= Date.now()) return;
    const timer = window.setInterval(() => {
      update();
      if (retryAt <= Date.now()) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [retryAt]);

  const countdown = remaining > 0 && (
    <p className="access-retry">
      Puoi richiedere un’altra email tra{" "}
      <strong>
        {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, "0")}
      </strong>
      .
    </p>
  );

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
          {feedback}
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
            <button className="primary" disabled={!configured || pending !== null}>
              {pending === "verify" ? "Verifica in corso…" : "Verifica il codice"}
            </button>
          </>
        ) : (
          <>
            {countdown}
            <button className="primary" disabled={!configured || pending !== null || remaining > 0}>
              {pending === "email" ? "Invio in corso…" : "Invia l’email di accesso"} <Mail size={17} />
            </button>
          </>
        )}
      </form>
      {sentEmail && (
        <form onSubmit={onSubmit} aria-busy={pending === "email"}>
          <p className="access-help">
            Se non trovi il messaggio, controlla Spam o Indesiderata.
          </p>
          <button type="button" className="text-button" aria-expanded={helpOpen} onClick={() => setHelpOpen(!helpOpen)}>
            {helpOpen ? "Chiudi aiuto per l’email" : "Non trovi l’email?"}
          </button>
          {countdown}
          {helpOpen && (
            <button className="secondary" disabled={!configured || pending !== null || remaining > 0}>
              {pending === "email" ? "Invio in corso…" : "Invia una nuova email"}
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
