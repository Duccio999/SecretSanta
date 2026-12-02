"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight, Check, Copy, Download, Ellipsis, Share, SquarePlus } from "lucide-react";

type Platform = "ios" | "android" | "in-app" | "mac-safari" | "desktop";
type InstallChoice = { outcome: "accepted" | "dismissed" };
type NativePrompt = Event & { prompt: () => Promise<unknown>; userChoice: Promise<InstallChoice> };
const dismissalKey = "sottolalbero:install-postponed-until";
const reminderDelay = 12_000;
const dismissalPeriod = 30 * 24 * 60 * 60 * 1000;

function detectPlatform(): Platform {
  const agent = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/i.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1);
  if (/WhatsApp|Instagram|FBAN|FBAV|; wv\)/i.test(agent) ||
      (ios && !/Safari\/|CriOS\/|FxiOS\/|EdgiOS\//i.test(agent))) return "in-app";
  if (ios) return "ios";
  if (/Android/i.test(agent)) return "android";
  if (/Macintosh.*Version\/.*Safari\//.test(agent)) return "mac-safari";
  return "desktop";
}

function wasPostponed() {
  try {
    return Number(localStorage.getItem(dismissalKey)) > Date.now();
  } catch {
    return false;
  }
}

export function usePwaInstallation(allowReminder: boolean) {
  const [platform, setPlatform] = useState<Platform | null>(null);
  const [installed, setInstalled] = useState(false);
  const [postponed, setPostponed] = useState(true);
  const [native, setNative] = useState<NativePrompt | null>(null);
  const [reminder, setReminder] = useState(false);
  const [updated, setUpdated] = useState(false);

  useEffect(() => {
    const display = matchMedia("(display-mode: standalone)");
    const device = navigator as Navigator & {
      standalone?: boolean;
      getInstalledRelatedApps?: () => Promise<{ platform: string }[]>;
    };
    let alive = true;
    const markInstalled = () => {
      setInstalled(true);
      setNative(null);
    };
    const readDisplay = () => {
      if (display.matches || device.standalone) markInstalled();
    };
    const capture = (event: Event) => {
      event.preventDefault();
      setNative(event as NativePrompt);
    };
    const readPostponement = () => setPostponed(wasPostponed());
    readDisplay();
    readPostponement();
    setPlatform(detectPlatform());
    void device.getInstalledRelatedApps?.().then((apps) => {
      if (alive && apps.some(({ platform }) => platform === "webapp")) markInstalled();
    }).catch(() => {});
    window.addEventListener("beforeinstallprompt", capture);
    window.addEventListener("appinstalled", markInstalled);
    window.addEventListener("storage", readPostponement);
    display.addEventListener("change", readDisplay);
    return () => {
      alive = false;
      window.removeEventListener("beforeinstallprompt", capture);
      window.removeEventListener("appinstalled", markInstalled);
      window.removeEventListener("storage", readPostponement);
      display.removeEventListener("change", readDisplay);
    };
  }, []);

  useEffect(() => {
    let serviceWorker: ServiceWorkerContainer | undefined;
    try {
      serviceWorker = navigator.serviceWorker;
    } catch {
      // Some embedded browsers expose the property but deny access to it.
      return;
    }
    if (!serviceWorker) return;
    let active = true;
    let registration: ServiceWorkerRegistration | undefined;
    let hadController = Boolean(serviceWorker.controller);
    let lastCheck = Date.now();
    const onController = () => {
      if (hadController) setUpdated(true);
      hadController = true;
    };
    const checkForUpdate = () => {
      if (!registration || document.hidden || Date.now() - lastCheck < 20 * 60_000) return;
      lastCheck = Date.now();
      void registration.update().catch(() => {});
    };
    serviceWorker.addEventListener("controllerchange", onController);
    document.addEventListener("visibilitychange", checkForUpdate);
    window.addEventListener("pageshow", checkForUpdate);
    void serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).then((worker) => {
      if (active) registration = worker;
    }).catch(() => {});
    return () => {
      active = false;
      serviceWorker.removeEventListener("controllerchange", onController);
      document.removeEventListener("visibilitychange", checkForUpdate);
      window.removeEventListener("pageshow", checkForUpdate);
    };
  }, []);

  const canRemind = allowReminder && !installed && !postponed &&
    (platform === "ios" || (platform === "android" && (Boolean(native) || reminder)));
  useEffect(() => {
    if (!canRemind) {
      setReminder(false);
      return;
    }
    const timer = window.setTimeout(() => setReminder(true), reminderDelay);
    return () => window.clearTimeout(timer);
  }, [canRemind]);

  function postpone() {
    setPostponed(true);
    setReminder(false);
    try {
      localStorage.setItem(dismissalKey, String(Date.now() + dismissalPeriod));
    } catch {}
  }

  async function install(): Promise<"closed" | "instructions"> {
    if (installed) return "closed";
    if (!native || platform === "ios" || platform === "in-app") return "instructions";
    setNative(null);
    try {
      await native.prompt();
      const { outcome } = await native.userChoice;
      if (outcome === "accepted") setInstalled(true);
      else postpone();
      return "closed";
    } catch {
      return "instructions";
    }
  }

  return { platform, installed, updated, postpone, install, showReminder: canRemind && reminder };
}

export function InstallApp({ platform, install, onLater, onDone }: {
  platform: Platform | null;
  install: () => Promise<"closed" | "instructions">;
  onLater: () => void;
  onDone: () => void;
}) {
  const [instructions, setInstructions] = useState(false);
  const [pending, setPending] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  async function begin() {
    if (pending) return;
    setPending(true);
    const result = await install();
    setPending(false);
    if (result === "instructions") setInstructions(true);
    else onDone();
  }

  async function copyAddress() {
    try {
      await navigator.clipboard.writeText(new URL("/", location.origin).href);
      setCopied(true);
      setCopyFailed(false);
    } catch {
      setCopyFailed(true);
    }
  }

  return (
    <>
      <div className="install-heading">
        {/* The raster mark belongs to the app's install metadata. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/pwa/icon-192.png" width={51} height={51} alt="" />
        <h2>Porta il Natale <em>con te.</em></h2>
      </div>
      <p>Installa Sottolalbero sul tuo telefono e ritrova tutti i tuoi Secret Santa in un tocco.</p>
      {instructions && (
        <div className="install-instructions" role="status">
          {platform === "ios" ? (
            <ol>
              <li><Share size={21} aria-hidden /> <span>Tocca <strong>Condividi</strong> nel browser.</span></li>
              <li><SquarePlus size={21} aria-hidden /> <span>Scegli <strong>Aggiungi alla schermata Home</strong>.</span></li>
              <li><Check size={21} aria-hidden /> <span>Se compare, lascia attivo <strong>Apri come app web</strong>, poi tocca <strong>Aggiungi</strong>.</span></li>
            </ol>
          ) : platform === "in-app" ? (
            <>
              <ol>
                <li><Ellipsis size={21} aria-hidden /> <span>Apri il menu del browser interno.</span></li>
                <li><ArrowUpRight size={21} aria-hidden /> <span>Scegli <strong>Apri nel browser</strong> per continuare in Safari o Chrome.</span></li>
              </ol>
              <button className="text-button" onClick={copyAddress}>
                {copied ? "Indirizzo copiato" : "Copia l’indirizzo"} <Copy size={16} aria-hidden />
              </button>
              {copyFailed && <input aria-label="Indirizzo di Sottolalbero" readOnly value={new URL("/", location.origin).href} onFocus={(event) => event.target.select()} />}
            </>
          ) : platform === "mac-safari" ? (
            <p>In Safari, scegli <strong>File → Aggiungi al Dock</strong>.</p>
          ) : platform === "android" ? (
            <p>Dal menu di Chrome, tocca <strong>Installa app</strong> o <strong>Aggiungi a schermata Home</strong>.</p>
          ) : (
            <p>In Chrome o Edge, cerca <strong>Installa app</strong> nella barra degli indirizzi o nel menu del browser.</p>
          )}
        </div>
      )}
      <div className="install-actions">
        {!instructions && (
          <button className="primary" type="button" disabled={pending} onClick={begin}>
            Installa Sottolalbero <Download size={17} aria-hidden />
          </button>
        )}
        <button className="text-button" type="button" disabled={pending} onClick={onLater}>
          Magari più tardi
        </button>
      </div>
    </>
  );
}
