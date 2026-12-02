import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, devices, expect, test, type Page } from "@playwright/test";

async function waitForWorker(page: Page) {
  await page.waitForFunction(() => Boolean(navigator.serviceWorker?.controller));
}

const installHeading = "Porta il Natale con te.";

test("il manifest, le icone e il service worker soddisfano i criteri Chromium", async ({ baseURL }, info) => {
  test.skip(info.project.name !== "desktop", "One Chromium installability check");
  const profile = await mkdtemp(join(tmpdir(), "sottolalbero-install-"));
  try {
    const context = await chromium.launchPersistentContext(profile, {
      baseURL,
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || "/usr/bin/chromium",
    });
    try {
      const page = context.pages()[0] ?? await context.newPage();
      await page.goto("/");
      await waitForWorker(page);
      await expect(page.locator('meta[name="viewport"]')).toHaveAttribute("content", /viewport-fit=cover/);
      await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute("href", /apple-touch-icon\.png/);
      await expect(page.locator('link[rel="apple-touch-startup-image"]').first()).toHaveAttribute("media", /orientation: portrait/);

      const devtools = await context.newCDPSession(page);
      const { data, errors } = await devtools.send("Page.getAppManifest");
      expect(errors).toEqual([]);
      const manifest = JSON.parse(data!);
      expect(manifest).toMatchObject({ id: "/", scope: "/", start_url: "/", display: "standalone" });
      expect(manifest.icons).toEqual(expect.arrayContaining([
        expect.objectContaining({ sizes: "192x192", purpose: "any" }),
        expect.objectContaining({ sizes: "512x512", purpose: "any" }),
        expect.objectContaining({ sizes: "512x512", purpose: "maskable" }),
      ]));
      await expect.poll(async () => (await devtools.send("Page.getInstallabilityErrors")).installabilityErrors).toEqual([]);

      const sizes = await page.evaluate(async (icons: { src: string }[]) => {
        return Promise.all(icons.map(async ({ src }) => {
          const icon = new Image();
          icon.src = src;
          await icon.decode();
          return `${icon.naturalWidth}x${icon.naturalHeight}`;
        }));
      }, manifest.icons);
      expect(sizes).toEqual(["192x192", "512x512", "512x512"]);
    } finally {
      await context.close();
    }
  } finally {
    await rm(profile, { force: true, recursive: true });
  }
});

test("Android: prompt nativo, pausa durante iscrizione ed estrazione e rifiuto persistente", async ({ page }, info) => {
  test.skip(info.project.name !== "android", "Android viewport and user agent");
  await page.clock.install();
  await page.goto("/");
  await waitForWorker(page);
  const defaultAllowed = await page.evaluate(() => {
    const calls = { count: 0 };
    Object.assign(window, { qaInstallCalls: calls });
    return dispatchEvent(Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
      prompt: async () => { calls.count++; },
      userChoice: Promise.resolve({ outcome: "dismissed" }),
    }));
  });
  expect(defaultAllowed).toBe(false);
  await page.getByRole("button", { name: "Organizza un Secret Santa", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Organizza un Secret Santa" })).toBeVisible();
  await page.clock.fastForward(13_000);
  await expect(page.getByRole("heading", { name: installHeading })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Organizza un Secret Santa" })).toHaveCount(0);
  await page.getByRole("button", { name: "Apri il regalo dimostrativo" }).click();
  await page.getByRole("button", { name: "Avvia l’estrazione" }).click();
  await expect(page.getByRole("button", { name: "Conferma l’estrazione" })).toBeVisible();
  await page.clock.fastForward(13_000);
  await expect(page.getByRole("heading", { name: installHeading })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Torna all’inizio" }).click();
  await page.clock.fastForward(13_000);
  await expect(page.getByRole("heading", { name: installHeading })).toBeVisible();
  await page.getByRole("button", { name: "Installa Sottolalbero", exact: true }).click();
  expect(await page.evaluate(() => (window as typeof window & { qaInstallCalls: { count: number } }).qaInstallCalls.count)).toBe(1);
  await expect(page.getByRole("heading", { name: installHeading })).toHaveCount(0);
  await page.reload();
  await waitForWorker(page);
  await page.clock.fastForward(13_000);
  await expect(page.getByRole("heading", { name: installHeading })).toHaveCount(0);
  await page.getByRole("button", { name: "Installa l’app" }).click();
  await expect(page.getByRole("heading", { name: installHeading })).toBeVisible();
});

test("iOS: guida dal menu Condividi e nessun promemoria in standalone", async ({ page }, info) => {
  test.skip(info.project.name !== "iphone", "iPhone viewport and user agent");
  await page.clock.install();
  await page.goto("/");
  await waitForWorker(page);
  await page.getByRole("button", { name: "Installa l’app" }).click();
  await page.getByRole("button", { name: "Installa Sottolalbero", exact: true }).click();
  await expect(page.getByText("Condividi", { exact: true })).toBeVisible();
  await expect(page.getByText("Aggiungi alla schermata Home", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Magari più tardi" }).click();
  await page.reload();
  await page.clock.fastForward(13_000);
  await expect(page.getByRole("heading", { name: installHeading })).toHaveCount(0);
  await page.addInitScript(() => {
    localStorage.removeItem("sottolalbero:install-postponed-until");
    Object.defineProperty(navigator, "standalone", { value: true });
  });
  await page.reload();
  await waitForWorker(page);
  await page.clock.fastForward(13_000);
  await expect(page.getByRole("heading", { name: installHeading })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Installa l’app" })).toHaveCount(0);
});

test("WhatsApp: istruzioni per aprire il sito nel browser", async ({ browser, baseURL }, info) => {
  test.skip(info.project.name !== "android", "Android in-app browser profile");
  const context = await browser.newContext({ baseURL, userAgent: "Mozilla/5.0 (Linux; Android 14; wv) WhatsApp/2.25" });
  try {
    const page = await context.newPage();
    await page.goto("/");
    await page.getByRole("button", { name: "Installa l’app" }).click();
    await page.getByRole("button", { name: "Installa Sottolalbero", exact: true }).click();
    await expect(page.getByText("Apri nel browser", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Copia l’indirizzo" })).toBeVisible();
  } finally {
    await context.close();
  }
});

test("WhatsApp su iPhone: il promemoria non copre il pulsante principale", async ({ browser, baseURL }, info) => {
  test.skip(info.project.name !== "iphone", "Mobile touch and WhatsApp user agent");
  const { defaultBrowserType: _defaultBrowserType, ...iphone } = devices["iPhone 13"];
  const context = await browser.newContext({
    ...iphone,
    baseURL,
    viewport: { width: 390, height: 605 },
    userAgent: `${iphone.userAgent} WhatsApp/2.26`,
  });
  try {
    const page = await context.newPage();
    await page.clock.install();
    await page.goto("/");
    await waitForWorker(page);
    const create = page.getByRole("button", { name: "Organizza un Secret Santa", exact: true });
    await create.evaluate((button) => {
      const top = button.getBoundingClientRect().top + scrollY - (innerHeight - 108);
      window.scrollTo({ top, behavior: "instant" });
    });
    await page.clock.fastForward(13_000);
    await expect(page.getByRole("heading", { name: installHeading })).toHaveCount(0);
    const button = await create.boundingBox();
    expect(button).not.toBeNull();
    await page.touchscreen.tap(button!.x + button!.width / 2, button!.y + button!.height / 2);
    await expect(page.getByLabel("Nome del gruppo")).toBeVisible();
  } finally {
    await context.close();
  }
});

test("homepage e invito restano interattivi quando il browser nega il service worker", async ({ page }, info) => {
  test.skip(info.project.name !== "iphone", "Mobile touch profile");
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "serviceWorker", {
      get() { throw new DOMException("Service worker denied", "SecurityError"); },
    });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Organizza un Secret Santa", exact: true }).tap();
  await expect(page.getByLabel("Nome del gruppo")).toBeVisible();
  await page.goto("/?invito=CODICEQA13");
  await expect(page.getByLabel("Codice d’invito")).toHaveValue("CODICEQA13");
  await page.getByLabel("Nome o soprannome").fill("Visitatore QA");
  await page.getByRole("button", { name: "Continua con email", exact: true }).tap();
  await expect(page.getByLabel("La tua email")).toBeVisible();
  expect(errors).toEqual([]);
});

test("offline: schermata natalizia e cache limitata agli asset pubblici", async ({ page, context }, info) => {
  test.skip(info.project.name !== "desktop", "One real service worker offline check");
  await page.goto("/");
  await waitForWorker(page);
  const url = "/?vista=gruppi";
  await page.goto(url);
  await page.evaluate(() => Promise.all([
    fetch("/notte-mobile.webp"),
    fetch("/pwa/icon-192.png?token=fixture", { headers: { Authorization: "Bearer fixture" } }),
    fetch("/storage/v1/object/sign/avatars/fixture.jpg?token=fixture"),
  ]));
  const files = await page.evaluate(async () => {
    const names = (await caches.keys()).filter((name) => name.startsWith("sottolalbero-offline-"));
    const requests = await Promise.all(names.map(async (name) => (await caches.open(name)).keys()));
    return requests.flat().map(({ url }) => new URL(url).pathname).sort();
  });
  expect(files).toEqual(["/offline.html", "/pwa/icon-192.png"]);
  await context.setOffline(true);
  await page.reload();
  await expect(page).toHaveURL(/\?vista=gruppi$/);
  await expect(page.getByRole("heading", { name: "Sei offline." })).toBeVisible();
  await expect(page.getByText("Riconnettiti a Internet per ritrovare i tuoi Secret Santa.")).toBeVisible();
  expect(await page.locator("main img").evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth === 192)).toBe(true);
  await context.setOffline(false);
  await page.getByRole("button", { name: "Riprova" }).click();
  await expect(page.getByRole("heading", { name: "Sei offline." })).toHaveCount(0);
  await expect(page).toHaveURL(/\?vista=gruppi$/);
});

test("un nuovo service worker attiva la release e rimuove solo la vecchia cache dell’app", async ({ page, request }, info) => {
  test.skip(info.project.name !== "desktop", "One real two-release service worker check");
  const script = await (await request.get("/sw.js")).text();
  const icon = await (await request.get("/pwa/icon-192.png")).body();
  const version = /const CACHE = PREFIX \+ "[^"]+";/;
  expect(script).toMatch(version);
  let release = "fixture-one";
  const server = createServer((incoming, outgoing) => {
    const path = new URL(incoming.url || "/", "http://localhost").pathname;
    switch (path) {
      case "/sw.js":
        outgoing.writeHead(200, { "Content-Type": "application/javascript", "Cache-Control": "no-store" });
        outgoing.end(script.replace(version, `const CACHE = PREFIX + "${release}";`));
        break;
      case "/offline.html":
        outgoing.writeHead(200, { "Content-Type": "text/html" });
        outgoing.end(`<h1>Offline ${release}</h1>`);
        break;
      case "/pwa/icon-192.png":
        outgoing.writeHead(200, { "Content-Type": "image/png" });
        outgoing.end(icon);
        break;
      default:
        outgoing.writeHead(200, { "Content-Type": "text/html", "Cache-Control": "no-store" });
        outgoing.end(`<h1>${release}</h1>`);
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const address = server.address();
    if (!address || typeof address === "string") throw Error("Missing test port");
    await page.goto(`http://127.0.0.1:${address.port}/`);
    await page.evaluate(async () => {
      await caches.open("unrelated-fixture");
      await navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" });
    });
    await waitForWorker(page);
    await expect.poll(() => page.evaluate(() => caches.keys())).toContain("sottolalbero-offline-fixture-one");
    release = "fixture-two";
    await page.evaluate(async () => (await navigator.serviceWorker.ready).update());
    await expect.poll(async () => (await page.evaluate(() => caches.keys())).sort()).toEqual([
      "sottolalbero-offline-fixture-two", "unrelated-fixture",
    ]);
    await expect(page.getByRole("heading", { name: "fixture-one" })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("heading", { name: "fixture-two" })).toBeVisible();
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
