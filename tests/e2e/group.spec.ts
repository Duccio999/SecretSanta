import { chromium, expect, test, type BrowserContext, type Page } from "@playwright/test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  fixtureEmailCode,
  installGateway,
  mockInboxLink,
  people,
  seed,
  sql,
  testOrigin,
  type RefreshFixture,
} from "./fixtures/postgres";

test("sei partecipanti con PostgreSQL isolato e accesso email simulato", async ({
  browser,
}, info) => {
  test.skip(
    process.env.SOTTOLALBERO_POSTGRES_E2E !== "1" ||
      info.project.name !== "desktop",
    "One opt-in isolated database and local synthetic email fixture",
  );
  test.setTimeout(120000);
  await seed();
  const inbox = new Map<string, string>();
  const contexts: BrowserContext[] = [];
  const photos = new Map<string, Buffer>();
  const profile = await mkdtemp(join(tmpdir(), "sottolalbero-browser-"));
  const refresh: RefreshFixture = { requests: 0 };
  async function session() {
    const context = await browser.newContext({
      baseURL: testOrigin,
      reducedMotion: "reduce",
    });
    contexts.push(context);
    await installGateway(context, inbox, photos);
    return context.newPage();
  }
  async function requestEmail(page: Page, index: number, expected: string) {
    const person = people[index];
    await page.getByLabel("La tua email").fill(person.email);
    await page
      .getByRole("button", { name: "Invia l’email di accesso" })
      .click();
    await expect(
      page.getByRole("heading", { name: "Controlla la tua email." }),
    ).toBeVisible();
    const redirect = inbox.get(person.email)!;
    expect(redirect).toContain(expected);
    return redirect;
  }

  async function access(page: Page, index: number, expected: string, destination = page) {
    const redirect = await requestEmail(page, index, expected);
    await destination.goto(mockInboxLink(redirect, people[index]));
  }

  async function openProfile() {
    const context = await chromium.launchPersistentContext(profile, {
      baseURL: testOrigin,
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || "/usr/bin/chromium",
      reducedMotion: "reduce",
    });
    contexts.push(context);
    await context.addInitScript(() => {
      Object.defineProperty(navigator, "standalone", { value: true });
    });
    await installGateway(context, inbox, photos, refresh);
    return context.pages()[0] ?? context.newPage();
  }

  async function expireStoredAccessToken(page: Page) {
    await page.evaluate(() => {
      const key = Object.keys(localStorage).find((name) => name.endsWith("-auth-token"));
      if (!key) throw Error("Missing fixture session");
      const session = JSON.parse(localStorage.getItem(key)!);
      session.expires_at = Math.floor(Date.now() / 1000) - 1;
      localStorage.setItem(key, JSON.stringify(session));
    });
  }

  try {
    const owner = await session();
    await owner.goto("/");
    await owner
      .getByRole("button", { name: "Organizza un Secret Santa" })
      .click();
    await owner.getByLabel("Nome del gruppo").fill("Natale QA");
    await owner.getByLabel("Il tuo nome").fill(people[0].name);
    await owner.getByLabel("Data dello scambio").fill("2027-12-24");
    await owner.getByRole("button", { name: "Continua con email" }).click();
    await access(owner, 0, "azione=organizza");
    await expect(owner.getByLabel("Nome del gruppo")).toHaveValue("Natale QA");
    await owner.getByRole("button", { name: "Crea il gruppo" }).click();
    await expect(
      owner.getByRole("heading", { name: "Natale QA" }),
    ).toBeVisible();
    await owner.getByRole("button", { name: "Invita", exact: true }).click();
    const invite = await owner.getByLabel("Link d’invito").inputValue();
    const inviteCallback = `/accesso/invito/${new URL(invite).searchParams.get("invito")}`;
    expect(
      await owner.getByRole("link", { name: "WhatsApp" }).getAttribute("href"),
    ).toContain(encodeURIComponent(invite));
    await owner.keyboard.press("Escape");

    const participants = await Promise.all(
      people.slice(1, 6).map(async (person, index) => {
        const page = await session();
        await page.goto(invite);
        await page.getByLabel("Nome o soprannome").fill(person.name);
        await page.getByRole("button", { name: "Continua con email" }).click();
        if (index === 0) {
          await requestEmail(page, index + 1, inviteCallback);
          await page.getByLabel("Codice di accesso").fill(fixtureEmailCode);
          await page.getByRole("button", { name: "Verifica il codice" }).click();
          await expect(page.getByRole("button", { name: "Entra nel gruppo" })).toBeVisible();
          await expect(page).toHaveURL(invite);
        } else {
          await access(page, index + 1, inviteCallback);
        }
        await expect(page.getByLabel("Nome o soprannome")).toHaveValue(
          person.name,
        );
        await page.getByRole("button", { name: "Entra nel gruppo" }).click();
        await expect(
          page.getByRole("heading", { name: "Natale QA" }),
        ).toBeVisible();
        await page
          .getByLabel("I tuoi desideri")
          .fill(`Il desiderio di ${person.name}`);
        await page.getByRole("button", { name: "Salva i desideri" }).click();
        await expect(
          page
            .getByRole("status")
            .filter({ hasText: "Lista dei desideri salvata" }),
        ).toBeVisible();
        return page;
      }),
    );
    await expect(owner.locator(".member")).toHaveCount(6, { timeout: 12000 });
    const guest = participants[0];
    await guest
      .getByRole("button", { name: "Scegli o scatta la tua foto" })
      .click();
    const image = await guest.screenshot();
    await guest
      .getByLabel("File dalla galleria")
      .setInputFiles({ name: "qa.png", mimeType: "image/png", buffer: image });
    await guest.getByLabel("Zoom").fill("1.8");
    let uploads = 0;
    guest.on("request", (request) => {
      if (
        request.method() === "POST" &&
        new URL(request.url()).pathname.startsWith(
          "/storage/v1/object/avatars/",
        )
      )
        uploads++;
    });
    await guest.route(
      "**/rest/v1/rpc/set_photo",
      (route) =>
        route.fulfill({
          status: 400,
          json: {
            code: "42702",
            message: "column reference event_id is ambiguous",
          },
        }),
      { times: 1 },
    );
    await guest.getByRole("button", { name: "Salva la foto" }).click();
    await expect(
      guest.getByRole("alert").filter({ hasText: "La foto è stata caricata" }),
    ).toBeVisible();
    await expect(
      guest.getByText("column reference event_id is ambiguous"),
    ).toHaveCount(0);
    expect(uploads).toBe(1);

    await guest.route(
      "**/storage/v1/object/sign/avatars/*/*",
      (route) =>
        route.fulfill({
          status: 403,
          json: { statusCode: "403", message: "Signing unavailable" },
        }),
      { times: 1 },
    );
    await guest
      .getByRole("button", { name: "Riprova il collegamento" })
      .click();
    await expect(
      guest.getByRole("alert").filter({ hasText: "La foto è collegata" }),
    ).toBeVisible();
    expect(uploads).toBe(1);
    await guest.getByRole("button", { name: "Riprova l’anteprima" }).click();
    await expect(guest.locator(".member img")).toBeVisible();
    expect(uploads).toBe(1);

    await guest
      .getByRole("button", { name: "Scegli o scatta la tua foto" })
      .click();
    await guest
      .getByLabel("File dalla galleria")
      .setInputFiles({ name: "qa.png", mimeType: "image/png", buffer: image });
    await guest.getByLabel("Zoom").fill("2.5");
    await guest.getByRole("button", { name: "Salva la foto" }).click();
    await expect(
      guest.getByRole("heading", { name: "La tua foto." }),
    ).toHaveCount(0);
    expect(uploads).toBe(2);
    expect(photos.size).toBe(1);
    await expect
      .poll(
        () =>
          owner
            .locator(".member img")
            .evaluateAll((images) =>
              images.some(
                (image) => (image as HTMLImageElement).naturalWidth > 0,
              ),
            ),
        { timeout: 12000 },
      )
      .toBe(true);
    await expect(
      guest.getByRole("button", { name: "Impostazioni del gruppo" }),
    ).toHaveCount(0);

    await owner.getByLabel("Chi regala").selectOption(people[0].id);
    await owner.getByLabel("Destinatario escluso").selectOption(people[1].id);
    await owner.getByRole("button", { name: "Aggiungi esclusione" }).click();
    await expect(
      owner.getByRole("status").filter({ hasText: "Esclusione aggiunta" }),
    ).toBeVisible();

    const eventId = await sql("select id from events where name = 'Natale QA'");
    const draw = `select public.draw_event('${eventId}')`;
    await expect(sql(draw, people[1].id)).rejects.toThrow(/organizzatore/i);
    await owner.getByRole("button", { name: "Avvia l’estrazione" }).click();
    const httpDraw = owner.waitForResponse((response) =>
      response.url().endsWith("/rpc/draw_event"),
    );
    const [httpResult, sqlResult] = await Promise.all([
      httpDraw,
      sql(draw, people[0].id).then(
        () => ({ ok: true, error: "" }),
        (error) => ({ ok: false, error: String(error) }),
      ),
      owner.getByRole("button", { name: "Conferma l’estrazione" }).click(),
    ]);
    expect(Number(httpResult.ok()) + Number(sqlResult.ok)).toBe(1);
    if (!httpResult.ok()) {
      expect((await httpResult.json()).message).toMatch(/già effettuata/i);
      await owner.keyboard.press("Escape");
    } else {
      expect(sqlResult.error).toMatch(/già effettuata/i);
    }
    await expect(
      owner.getByRole("button", { name: "Rivela il mio destinatario" }),
    ).toBeVisible({ timeout: 15000 });
    const assignments = JSON.parse(
      await sql(
        `select json_agg(a) from assignments a where event_id = '${eventId}'`,
      ),
    );
    expect(
      new Set(assignments.map((row: { recipient: string }) => row.recipient))
        .size,
    ).toBe(6);
    expect(
      assignments.every(
        (row: { giver: string; recipient: string }) =>
          row.giver !== row.recipient,
      ),
    ).toBe(true);
    expect(
      assignments.find((row: { giver: string }) => row.giver === people[0].id)
        .recipient,
    ).not.toBe(people[1].id);
    await expect(
      sql(
        `select * from assignments where event_id = '${eventId}'`,
        people[0].id,
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(
      sql(`select public.my_recipient('${eventId}')`, people[6].id),
    ).rejects.toThrow(/non disponibile/);
    await expect(
      sql(`select id from events where id = '${eventId}'`, people[6].id),
    ).resolves.toBe("");

    for (const [index, page] of [owner, ...participants].entries()) {
      const own = assignments.find(
        (row: { giver: string }) => row.giver === people[index].id,
      );
      const target = people.find((person) => person.id === own.recipient)!;
      await page
        .getByRole("button", { name: "Rivela il mio destinatario" })
        .click({ timeout: 15000 });
      await expect(page.locator(".recipient h2")).toHaveText(target.name);
      if (target.id !== people[0].id)
        await expect(page.locator(".recipient-wishes")).toContainText(
          `Il desiderio di ${target.name}`,
        );
    }
    const groupPath = `/?gruppo=${eventId}`;
    let secondDevice = await openProfile();
    const invitationView = await session();
    await invitationView.goto(invite);
    await invitationView.getByLabel("Nome o soprannome").fill(people[1].name);
    await invitationView.getByRole("button", { name: "Continua con email" }).click();
    await access(invitationView, 1, inviteCallback, secondDevice);
    await expect(secondDevice).toHaveURL(testOrigin + groupPath);
    await secondDevice
      .getByRole("button", { name: "Rivedi il destinatario" })
      .click();
    await expect(secondDevice.locator(".recipient h2")).toBeVisible();
    await secondDevice.reload();
    await expect(secondDevice.getByRole("heading", { name: "Natale QA" })).toBeVisible();
    await expect(secondDevice.locator(".recipient h2")).toHaveCount(0);
    await expect(secondDevice).toHaveURL(testOrigin + groupPath);
    await expect(secondDevice.getByLabel("I tuoi desideri")).toHaveValue(`Il desiderio di ${people[1].name}`);
    await expect(secondDevice.locator(".member img")).toBeVisible();
    inbox.delete(people[1].email);

    await secondDevice.context().close();
    secondDevice = await openProfile();
    await secondDevice.goto(groupPath);
    await expect(secondDevice.getByRole("heading", { name: "Natale QA" })).toBeVisible();
    await secondDevice.waitForFunction(() => Boolean(navigator.serviceWorker?.controller));
    await expect(secondDevice.getByRole("button", { name: "Installa l’app" })).toHaveCount(0);
    await expect(secondDevice.getByLabel("La tua email")).toHaveCount(0);
    await secondDevice.getByRole("button", { name: "I miei Secret Santa" }).click();
    await expect(secondDevice.getByText(people[1].email)).toBeVisible();
    await secondDevice.reload();
    await expect(secondDevice.getByRole("button", { name: "Natale QA" })).toBeVisible();
    await secondDevice.goBack();
    await expect(secondDevice).toHaveURL(testOrigin + groupPath);
    await expect(secondDevice.getByRole("heading", { name: "Natale QA" })).toBeVisible();
    expect(inbox.has(people[1].email)).toBe(false);

    await secondDevice.goto(`${groupPath}&callback=scaduto#error=access_denied&error_code=otp_expired`);
    await expect(secondDevice.getByRole("heading", { name: "Natale QA" })).toBeVisible();
    await expect(secondDevice.getByLabel("La tua email")).toHaveCount(0);
    await expect(secondDevice).toHaveURL(/callback=scaduto$/);
    await secondDevice.goto(groupPath);
    await expect(secondDevice.getByRole("heading", { name: "Natale QA" })).toBeVisible();

    await expireStoredAccessToken(secondDevice);
    let releaseRefresh: () => void = () => {};
    refresh.pause = new Promise<void>((resolve) => { releaseRefresh = resolve; });
    try {
      await secondDevice.reload({ waitUntil: "domcontentloaded" });
      await expect.poll(() => refresh.requests).toBe(1);
      await expect(secondDevice.getByRole("status", { name: "" }).filter({ hasText: "Stiamo ritrovando la tua sessione" })).toBeVisible();
      await expect(secondDevice.getByLabel("La tua email")).toHaveCount(0);
    } finally {
      releaseRefresh();
      refresh.pause = undefined;
    }
    await expect(secondDevice.getByRole("heading", { name: "Natale QA" })).toBeVisible();
    expect(inbox.has(people[1].email)).toBe(false);

    refresh.reject = true;
    await expireStoredAccessToken(secondDevice);
    await secondDevice.reload();
    await expect(secondDevice.getByLabel("La tua email")).toBeVisible();
    expect(refresh.received).toBe(`test-rotated:${people[1].id}`);
    await expect(secondDevice).toHaveURL(testOrigin + groupPath);
    await expect(secondDevice.getByRole("heading", { name: "Natale QA" })).toHaveCount(0);
    await access(secondDevice, 1, `gruppo=${eventId}`);
    await expect(secondDevice.getByLabel("I tuoi desideri")).toHaveValue(`Il desiderio di ${people[1].name}`);
    await expect(secondDevice.locator(".member img")).toBeVisible();
    await secondDevice.getByRole("button", { name: "Rivedi il destinatario" }).click();
    await expect(secondDevice.locator(".recipient h2")).toHaveText(
      people.find((person) => person.id === assignments.find(
        (row: { giver: string }) => row.giver === people[1].id,
      ).recipient)!.name,
    );
    const cachedPaths = await secondDevice.evaluate(async () => {
      const names = (await caches.keys()).filter((name) => name.startsWith("sottolalbero-offline-"));
      const requests = await Promise.all(names.map(async (name) => (await caches.open(name)).keys()));
      return requests.flat().map(({ url }) => new URL(url).pathname).sort();
    });
    expect(cachedPaths).toEqual(["/offline.html", "/pwa/icon-192.png"]);
    await secondDevice.getByRole("button", { name: "I miei Secret Santa" }).click();
    await secondDevice.getByRole("button", { name: "Esci", exact: true }).click();
    await expect(secondDevice).toHaveURL(testOrigin + "/");
    await secondDevice.goto(groupPath);
    await expect(secondDevice.getByLabel("La tua email")).toBeVisible();
    await expect(secondDevice.locator(".recipient h2")).toHaveCount(0);
    await expect(guest.getByRole("heading", { name: "Natale QA" })).toBeVisible();

    const outsider = await session();
    await outsider.goto(groupPath);
    await access(outsider, 6, `gruppo=${eventId}`);
    await expect(outsider.getByRole("heading", { name: "Gruppo non disponibile." })).toBeVisible();
    await expect(outsider.getByRole("heading", { name: "Natale QA" })).toHaveCount(0);
    await expect(outsider.locator(".recipient h2")).toHaveCount(0);

    await guest.goto("/?invito=INESISTENTE");
    await guest.getByLabel("Nome o soprannome").fill(people[1].name);
    await guest.getByRole("button", { name: "Entra nel gruppo" }).click();
    await expect(
      guest.getByRole("status").filter({ hasText: "Invito non disponibile" }),
    ).toBeVisible();
    await expect(guest.getByLabel("Codice d’invito")).toHaveValue(
      "INESISTENTE",
    );
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
    await rm(profile, { force: true, recursive: true });
  }
});
