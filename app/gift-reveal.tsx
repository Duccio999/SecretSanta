import { ArrowRight, Gift, LockKeyhole, Sparkles } from "lucide-react";
import { Ornament } from "./ornaments";

export type Recipient = {
  name: string;
  avatar: string;
  wishes: string;
  photo_path?: string;
  photo_url?: string;
};

export const unwrapDuration = 3100;

export function Present() {
  return (
    <div className="present" aria-hidden>
      <div className="gift-light" />
      <div className="gift-box">
        <i />
      </div>
      <div className="gift-lid">
        <i />
        <span className="gift-bow" />
      </div>
    </div>
  );
}

export function GiftReveal({
  drawn,
  busy,
  opening,
  recipient,
  seen,
  budget,
  organizer,
  memberCount,
  onDraw,
  onReveal,
}: {
  drawn: boolean;
  busy: boolean;
  opening: boolean;
  recipient: Recipient | null;
  seen: boolean;
  budget: number;
  organizer: boolean;
  memberCount: number;
  onDraw: () => void;
  onReveal: (animate: boolean) => void;
}) {
  return (
    <aside className="reveal-card" aria-busy={opening}>
      <p className="eyebrow">
        <LockKeyhole size={14} /> Il tuo destinatario
      </p>
      {!drawn ? (
        <>
          <h2>Il regalo ti aspetta.</h2>
          <Present />
          <p>
            {organizer
              ? "Quando ci siete tutti, puoi avviare l’estrazione."
              : "Potrai aprirlo dopo l’estrazione del gruppo."}
          </p>
          {organizer && (
            <button
              disabled={busy || memberCount < 3}
              className="primary"
              onClick={onDraw}
            >
              Avvia l’estrazione <Sparkles size={17} />
            </button>
          )}
          {organizer && memberCount < 3 && (
            <small>Servono almeno 3 partecipanti.</small>
          )}
        </>
      ) : recipient ? (
        <div className="recipient" role="status">
          <div className="recipient-portrait">
            <Ornament
              value={recipient.avatar}
              photo={recipient.photo_url}
              name={recipient.name}
            />
          </div>
          <p>Quest’anno regali a</p>
          <h2>{recipient.name}</h2>
          <div className="recipient-wishes">
            <h3>La sua letterina</h3>
            <p>{recipient.wishes || "Non ha ancora aggiunto desideri."}</p>
          </div>
          <span className="recipient-budget">
            <Gift size={16} /> Budget €{budget}
          </span>
        </div>
      ) : (
        <>
          <h2>{seen ? "La tua sorpresa è qui." : "C’è un nome per te."}</h2>
          <div className={`gift-stage ${opening ? "gift-stage--opening" : ""}`}>
            <div className="gift-sparks" aria-hidden>
              {Array.from({ length: 16 }, (_, i) => (
                <i
                  key={i}
                  style={{
                    transform: `rotate(${i * 22.5}deg)`,
                    animationDelay: `${1.48 + (i % 4) * 0.12}s`,
                  }}
                />
              ))}
            </div>
            <button
              className="reveal-button"
              disabled={busy}
              onClick={() => onReveal(!seen)}
              aria-label="Rivela il mio destinatario"
            >
              <Present />
            </button>
          </div>
          <span className="sr-only" role="status">
            {opening ? "Apertura del regalo in corso" : ""}
          </span>
          <button
            disabled={busy}
            className="primary"
            onClick={() => onReveal(!seen)}
          >
            {opening
              ? "Sto sciogliendo il fiocco…"
              : seen
                ? "Rivedi il destinatario"
                : "Scarta il regalo"}{" "}
            <ArrowRight size={17} />
          </button>
        </>
      )}
    </aside>
  );
}
