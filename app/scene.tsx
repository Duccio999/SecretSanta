"use client";

import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Bell,
  CircleHelp,
  Gift,
  LockKeyhole,
  Sparkles,
  TreePine,
  Users,
} from "lucide-react";
import { useState } from "react";

const lights = [
  [59, 17],
  [55, 26],
  [62, 29],
  [53, 38],
  [59, 40],
  [65, 39],
  [51, 48],
  [57, 51],
  [67, 50],
  [49, 57],
  [61, 58],
  [69, 64],
  [52, 68],
  [57, 73],
  [64, 70],
  [71, 74],
  [46, 63],
  [48, 74],
];
const snow = Array.from({ length: 20 }, (_, i) => ({
  x: (i * 37 + 8) % 100,
  y: (i * 19 + 4) % 96,
  duration: 10 + ((i * 43) % 13),
  delay: -(i * 2.9),
}));

const steps = [
  {
    Icon: Users,
    title: "Riunisci il gruppo",
    description:
      "Scegli data e budget. Manda un invito a chi vuoi avere sotto l’albero.",
  },
  {
    Icon: Sparkles,
    title: "Lascia fare al caso",
    description:
      "Ognuno riceve un nome in segreto. Puoi anche indicare chi non deve essere abbinato.",
  },
  {
    Icon: Gift,
    title: "Prepara la sorpresa",
    description:
      "Scarta il tuo pacco, leggi i desideri e scegli un regalo che parli di quella persona.",
  },
];

export function Brand() {
  return (
    <a href="/" className="brand" aria-label="Sottolalbero, homepage">
      <TreePine size={23} strokeWidth={1.6} aria-hidden /> Sottolalbero
    </a>
  );
}

export function Landing({
  create,
  join,
  demo,
}: {
  create: () => void;
  join: () => void;
  demo: () => void;
}) {
  const [lit, setLit] = useState(false);
  return (
    <>
      <section className="hero">
        <div className="hero-scene">
          <picture>
            <source media="(max-width: 700px)" srcSet="/notte-mobile.webp" />
            <img
              src="/notte.webp"
              alt=""
              fetchPriority="high"
              width="1536"
              height="1024"
            />
          </picture>
          <div
            className={`tree-light ${lit ? "tree-light--lit" : ""}`}
            aria-hidden
          >
            {lights.map(([x, y], i) => (
              <i
                key={i}
                style={{
                  left: `${x}%`,
                  top: `${y}%`,
                  animationDelay: `${i * -0.63}s`,
                }}
              />
            ))}
          </div>
          <i className="shooting-star" aria-hidden />
          <div className="scene-snow" aria-hidden>
            {snow.map((flake, i) => (
              <i
                key={i}
                style={{
                  left: `${flake.x}%`,
                  top: `${flake.y}%`,
                  animationDuration: `${flake.duration}s`,
                  animationDelay: `${flake.delay}s`,
                }}
              />
            ))}
          </div>
        </div>
        <div className="hero-inner">
          <div className="hero-copy">
            <p className="eyebrow">
              <Sparkles size={15} aria-hidden /> Il tuo Secret Santa
            </p>
            <h1>
              Le sorprese <em>più belle</em>
              <br className="hero-break" /> stanno sotto l’albero.
            </h1>
            <p className="hero-description">
              Invita le tue persone, estraete i nomi in segreto e scoprite a chi
              fare un regalo.
            </p>
            <div className="hero-actions">
              <button className="primary" onClick={create}>
                Organizza un Secret Santa <ArrowUpRight size={18} />
              </button>
              <button className="hero-join" onClick={join}>
                Partecipa a un gruppo <ArrowRight size={17} />
              </button>
            </div>
          </div>
          <div className="scene-actions">
            <button
              className="scene-demo"
              onClick={demo}
              aria-label="Apri il regalo dimostrativo"
            >
              <Gift size={20} /> Prova la sorpresa <ArrowUpRight size={15} />
            </button>
            <button
              className="scene-lights"
              aria-label="Intensifica le luci dell’albero"
              aria-pressed={lit}
              onClick={() => setLit(!lit)}
            >
              <Sparkles size={19} />
            </button>
          </div>
        </div>
      </section>
      <section className="steps" id="come-funziona">
        <div className="section-heading">
          <div>
            <p className="eyebrow">
              <Bell size={15} /> Come funziona
            </p>
            <h2>
              Dal primo invito <em>all’ultimo fiocco.</em>
            </h2>
          </div>
          <ArrowDownRight
            className="steps-arrow"
            size={32}
            strokeWidth={1.1}
            aria-hidden
          />
        </div>
        <div className="step-grid">
          {steps.map(({ Icon, title, description }) => (
            <article key={title}>
              <Icon size={30} strokeWidth={1.4} aria-hidden />
              <h3>{title}</h3>
              <p>{description}</p>
            </article>
          ))}
        </div>
      </section>
      <section className="privacy-banner">
        <LockKeyhole size={34} strokeWidth={1.4} aria-hidden />
        <div>
          <h2>Ogni regalo ha il suo segreto.</h2>
          <p>Ognuno vede solo il proprio destinatario, anche chi organizza.</p>
        </div>
        <button className="text-button" onClick={demo}>
          <CircleHelp size={17} /> Esplora la demo <ArrowUpRight size={16} />
        </button>
      </section>
    </>
  );
}
