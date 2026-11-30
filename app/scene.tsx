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
import { useEffect, useRef, useState, type CSSProperties } from "react";

// Positions follow the original illustration. The mobile asset is a crop of it.
const lights = [
  [62, 17, 42],
  [60, 24, 14],
  [64, 25, 35],
  [58, 31, 53],
  [64, 34, 8],
  [61, 42, 48],
  [56, 38, 162],
  [67, 37, 31],
  [54, 47, 43],
  [61, 51, 12],
  [66, 46, 53],
  [71, 48, 43],
  [52, 55, 20],
  [57, 58, 153],
  [64, 59, 32],
  [72, 57, 47],
  [51, 66, 45],
  [59, 65, 8],
  [68, 68, 40],
  [74, 71, 160],
  [49, 75, 32],
  [56, 72, 49],
  [60, 78, 14],
  [67, 78, 46],
  [76, 77, 32],
  [54, 79, 43],
  [71, 82, 52],
].map(([x, y, hue], i) => ({
  x,
  y,
  hue,
  mobileX: (x * 15.36 - 450) / 9.72,
  duration: 6 + ((i * 11) % 29) * 0.24,
  delay: -((i * 1.73) % 9.3),
  diameter: 15 + ((i * 7) % 12),
  intensity: (68 + ((i * 7) % 17) * 2) / 100,
  sparkle: i === 5 || i === 8 || i === 18 || i === 24,
  extra: [2, 4, 9, 12, 17, 21, 23, 26].includes(i),
}));

function treePosition(x: number, y: number, mobileX: number) {
  return {
    "--tree-x": `${x}%`,
    "--tree-y": `${y}%`,
    "--tree-mobile-x": `${mobileX}%`,
  } as CSSProperties;
}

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
  const [sceneVisible, setSceneVisible] = useState(true);
  const scene = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = scene.current;
    if (!node || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(
      ([entry]) => setSceneVisible(entry.isIntersecting),
      {
        rootMargin: "80px",
      },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <>
      <section className="hero">
        <div ref={scene} className="hero-scene" data-paused={!sceneVisible}>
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
            {lights.map((light, i) => (
              <i
                key={i}
                className={`tree-bulb${light.sparkle ? " tree-bulb--sparkle" : ""}${light.extra ? " tree-bulb--extra" : ""}`}
                style={
                  {
                    ...treePosition(light.x, light.y, light.mobileX),
                    "--bulb-hue": light.hue,
                    "--bulb-size": `${light.diameter}px`,
                    "--bulb-intensity": light.intensity,
                    animationDuration: `${light.duration}s`,
                    animationDelay: `${light.delay}s`,
                  } as CSSProperties
                }
              />
            ))}
            <i
              className="tree-star"
              style={treePosition(62.3, 7.8, (62.3 * 15.36 - 450) / 9.72)}
            />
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
