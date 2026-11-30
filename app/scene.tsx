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

const chains = {
  crown: [6.8, -2.6],
  middle: [8.2, -6.6],
  lower: [9.4, -1.1],
} as const;

// Coordinates in the original artwork. An optional chain shares one timing.
const lights = ([
  [62, 17, 42, "crown"],
  [60, 24, 14],
  [65, 24, 35],
  [58, 31, 49, "crown"],
  [64, 34, 8],
  [61, 42, 48],
  [55, 38, 162, "crown"],
  [67, 37, 31],
  [53, 46, 43, "middle"],
  [61, 50, 12],
  [66, 46, 50, "middle"],
  [71, 48, 43],
  [52, 55, 20],
  [57, 55, 158, "middle"],
  [64, 58, 32, "lower"],
  [72, 56, 3],
  [51, 65, 45],
  [59, 64, 11, "lower"],
  [68, 67, 41, "lower"],
  [74, 68, 162],
  [49, 73, 32],
  [55, 70, 53],
  [60, 78, 14],
  [67, 77, 46],
  [76, 74, 32],
  [54, 79, 43],
  [71, 80, 52],
] as const).map(([x, y, hue, chain], i) => {
  const duration = 4.8 + ((i * 11) % 29) * 0.15;
  const timing = chain ? chains[chain] : [duration, -((i * 0.39) % 1) * duration];
  return {
    x,
    y,
    hue,
    chain,
    duration: timing[0],
    delay: timing[1],
    diameter: 29 + ((i * 7) % 17),
    intensity: (79 + ((i * 7) % 12) * 2) / 100,
    sparkle: i === 5 || i === 8 || i === 18,
    extra: [4, 12, 22, 23, 25, 26].includes(i),
  };
});

function treePosition(x: number, y: number) {
  return {
    "--tree-x": `${x}%`,
    "--tree-y": `${y}%`,
    // The 972 px mobile crop starts at x=450 in the 1536 px artwork.
    "--tree-mobile-x": `${(x * 15.36 - 450) / 9.72}%`,
  } as CSSProperties;
}

const snow = Array.from({ length: 32 }, (_, i) => ({
  x: (i * 37 + 8) % 100,
  y: (i * 23 + 4) % 108 - 12,
  size: [2, 3, 4, 2.5, 5][i % 5],
  opacity: (56 + ((i * 17) % 40)) / 100,
  drift: (i * 29) % 63 - 22,
  fall: 115 + (i * 37) % 135,
  duration: 8 + ((i * 43) % 13),
  delay: -(i * 1.91),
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
                data-chain={light.chain}
                style={
                  {
                    ...treePosition(light.x, light.y),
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
              style={treePosition(62.3, 7.8)}
            />
          </div>
          <i className="shooting-star" aria-hidden />
          <div className="scene-snow" aria-hidden>
            {snow.map((flake, i) => (
              <i
                key={i}
                style={
                  {
                    left: `${flake.x}%`,
                    top: `${flake.y}%`,
                    "--flake-size": `${flake.size}px`,
                    "--flake-opacity": flake.opacity,
                    "--flake-drift": `${flake.drift}px`,
                    "--flake-fall": `${flake.fall}px`,
                    animationDuration: `${flake.duration}s`,
                    animationDelay: `${flake.delay}s`,
                  } as CSSProperties
                }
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
