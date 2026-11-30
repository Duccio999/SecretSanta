import { ArrowLeft, Mail } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";

type AccessProps = {
  email: string;
  onEmail: (value: string) => void;
  sentEmail?: string;
  feedback?: string;
  retryAt?: number;
  pending: "email" | "google" | null;
  configured: boolean;
  googleEnabled: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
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
  onGoogle,
  onChangeAddress,
  onBack,
}: AccessProps) {
  const [helpOpen, setHelpOpen] = useState(false);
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
      Puoi richiedere un altro link tra{" "}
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
            Abbiamo richiesto un link per <strong>{sentEmail}</strong>. Aprilo
            per continuare.
          </>
        ) : (
          "Riceverai un link per accedere senza password."
        )}
      </p>
      {feedback && (
        <p className="access-feedback" role="alert">
          {feedback}
        </p>
      )}
      <form onSubmit={onSubmit} aria-busy={pending === "email"}>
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
        {sentEmail && (
          <>
            <p className="access-help">
              Se non trovi il messaggio, cerca “Sottolalbero” e controlla Spam o
              Indesiderata.
            </p>
            <button
              type="button"
              className="text-button"
              aria-expanded={helpOpen}
              onClick={() => setHelpOpen(!helpOpen)}
            >
              {helpOpen ? "Chiudi aiuto per l’email" : "Non trovi l’email?"}
            </button>
            {helpOpen && (
              <p className="access-help">
                Controlla l’indirizzo qui sopra. Se è corretto e il messaggio
                non arriva, puoi chiedere un nuovo link.
              </p>
            )}
          </>
        )}
        {countdown}
        {(!sentEmail || helpOpen) && (
          <button
            className="primary"
            disabled={!configured || pending !== null || remaining > 0}
          >
            {pending === "email"
              ? "Invio in corso…"
              : sentEmail
                ? "Invia un nuovo link"
                : "Invia il link di accesso"}{" "}
            <Mail size={17} />
          </button>
        )}
      </form>
      <div className="access-actions">
        {sentEmail && (
          <button
            className="text-button"
            disabled={pending !== null}
            onClick={() => {
              setHelpOpen(false);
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
