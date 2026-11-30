import { expect, test, type Page } from "@playwright/test";

async function noHorizontalScroll(page: Page) {
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
}

test("homepage, luci, moduli e collegamento inviti", async ({ page }, info) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "sotto l’albero",
  );
  const lights = page.getByRole("button", {
    name: "Intensifica le luci dell’albero",
  });
  await lights.click();
  await expect(lights).toHaveAttribute("aria-pressed", "true");
  await lights.click();
  await expect(lights).toHaveAttribute("aria-pressed", "false");
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.screenshot({
    path: info.outputPath("homepage.png"),
    fullPage: true,
    animations: "disabled",
  });
  await page
    .getByRole("button", { name: "Organizza un Secret Santa", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByLabel("Nome del gruppo").fill("Amici");
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", {
      name: "Organizza un Secret Santa",
      exact: true,
    }),
  ).toBeFocused();
  await noHorizontalScroll(page);
  await page.getByRole("button", { name: "Partecipa a un gruppo" }).click();
  await expect(page.getByLabel("Codice d’invito")).toBeVisible();
  await page.getByRole("radio", { name: "Stella", exact: true }).check();
  await expect(
    page.getByRole("radio", { name: "Stella", exact: true }),
  ).toBeChecked();
});

test("dashboard e apertura animata del regalo", async ({ page }, info) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "Apri il regalo dimostrativo" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Natale con i soliti" }),
  ).toBeVisible();
  await expect(page.locator(".member")).toHaveCount(6);
  await page.screenshot({
    path: info.outputPath("gruppo.png"),
    fullPage: true,
    animations: "disabled",
  });
  await page.getByRole("button", { name: "Avvia l’estrazione" }).click();
  await page.getByRole("button", { name: "Conferma l’estrazione" }).click();
  await page
    .getByRole("button", { name: "Rivela il mio destinatario" })
    .click();
  await expect(page.locator(".gift-stage")).toHaveClass(/gift-stage--opening/);
  await expect(page.locator(".recipient")).toHaveCount(0);
  await expect(page.locator(".recipient")).toContainText("Giulia");
  await expect(page.locator(".recipient")).toContainText("Budget €25");
  await page.screenshot({
    path: info.outputPath("rivelazione.png"),
    fullPage: true,
    animations: "disabled",
  });
  await noHorizontalScroll(page);
});

test("invito riapre il modulo e non viene indicizzato", async ({
  page,
  request,
}) => {
  await page.goto("/?invito=abc123");
  await expect(page.getByLabel("Codice d’invito")).toHaveValue("ABC123");
  expect((await request.get("/?invito=ABC123")).headers()["x-robots-tag"]).toBe(
    "noindex, nofollow",
  );
  expect((await request.get("/")).headers()["x-robots-tag"]).toBeUndefined();
});

test("foto, ritaglio e modalità movimento ridotto", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page
    .getByRole("button", { name: "Apri il regalo dimostrativo" })
    .click();
  await page
    .getByRole("button", { name: "Scegli o scatta la tua foto" })
    .click();
  const photo = await page.screenshot();
  await page.getByLabel("File dalla galleria").setInputFiles({
    name: "avatar.png",
    mimeType: "image/png",
    buffer: photo,
  });
  await expect(
    page.getByRole("img", { name: "Anteprima del ritaglio" }),
  ).toBeVisible();
  await page.getByLabel("Zoom").fill("1.5");
  await page.getByRole("button", { name: "Salva la foto" }).click();
  await expect(page.locator(".member img")).toBeVisible();
  await page.getByRole("button", { name: "Avvia l’estrazione" }).click();
  await page.getByRole("button", { name: "Conferma l’estrazione" }).click();
  await page
    .getByRole("button", { name: "Rivela il mio destinatario" })
    .click();
  await expect(page.locator(".recipient")).toContainText("Giulia", {
    timeout: 1200,
  });
});

test("ritaglio di una foto ad alta risoluzione con tocco e pinch", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "Apri il regalo dimostrativo" })
    .click();
  await page
    .getByRole("button", { name: "Scegli o scatta la tua foto" })
    .click();
  await page
    .getByRole("button", { name: "Scatta una foto", exact: true })
    .focus();
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("button", { name: "Chiudi", exact: true }),
  ).toBeFocused();
  const photo = await page.evaluate(() => {
    const source = document.createElement("canvas");
    source.width = 4200;
    source.height = 2800;
    const ctx = source.getContext("2d")!;
    ctx.fillStyle = "#913846";
    ctx.fillRect(0, 0, 2100, 2800);
    ctx.fillStyle = "#335e4d";
    ctx.fillRect(2100, 0, 2100, 2800);
    return source.toDataURL("image/jpeg").split(",")[1];
  });
  const picker = page.getByRole("button", { name: "Scegli dalla galleria" });
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    picker.click(),
  ]);
  await chooser.setFiles({
    name: "grande.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from(photo, "base64"),
  });

  const preview = page.getByRole("img", { name: "Anteprima del ritaglio" });
  await expect(preview).toBeVisible();
  const box = (await preview.boundingBox())!;
  const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const input = await context.newCDPSession(page);
  const touch = (
    type: "touchStart" | "touchMove" | "touchEnd",
    offsets: number[],
  ) =>
    input.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: offsets.map((offset, id) => ({
        id,
        x: center.x + offset,
        y: center.y,
      })),
    });

  await touch("touchStart", [-20, 20]);
  await touch("touchMove", [-55, 55]);
  await touch("touchEnd", []);
  await expect
    .poll(async () => Number(await page.getByLabel("Zoom").inputValue()))
    .toBeGreaterThan(1.5);

  const horizontal = page.getByLabel("Posizione orizzontale");
  const before = Number(await horizontal.inputValue());
  await touch("touchStart", [0]);
  await touch("touchMove", [34]);
  await touch("touchEnd", []);
  await expect
    .poll(async () => Number(await horizontal.inputValue()))
    .toBeLessThan(before);
  await page.getByRole("button", { name: "Salva la foto" }).click();
  const avatar = page.locator(".member img");
  await expect(avatar).toBeVisible();
  await expect
    .poll(() =>
      avatar.evaluate((image: HTMLImageElement) => ({
        size: image.naturalWidth,
        jpeg: image.src.startsWith("data:image/jpeg;base64,"),
      })),
    )
    .toEqual({ size: 512, jpeg: true });
});

test("le lucine si animano separatamente e rispettano il movimento ridotto", async ({
  page,
}) => {
  await page.goto("/");
  const scene = page.locator(".hero-scene");
  const bulbs = scene.locator(".tree-bulb");
  await expect(bulbs.first()).toBeVisible();
  const normal = await scene.evaluate((node) => {
    const visible = Array.from(
      node.querySelectorAll<HTMLElement>(".tree-bulb"),
    ).filter((element) => getComputedStyle(element).display !== "none");
    return {
      count: visible.length,
      periods: new Set(
        visible.map((element) => getComputedStyle(element).animationDuration),
      ).size,
      phases: new Set(
        visible.map((element) => getComputedStyle(element).animationDelay),
      ).size,
      colors: new Set(
        visible.map((element) => element.style.getPropertyValue("--bulb-hue")),
      ).size,
      intensities: new Set(
        visible.map((element) =>
          element.style.getPropertyValue("--bulb-intensity"),
        ),
      ).size,
      image: getComputedStyle(node.querySelector("img")!).animationName,
      star: getComputedStyle(node.querySelector(".tree-star")!).animationName,
      snow: getComputedStyle(node.querySelector(".scene-snow i")!)
        .animationName,
    };
  });
  expect(normal.count).toBeGreaterThanOrEqual(18);
  expect(normal.count).toBeLessThan(30);
  expect(normal.periods).toBe(normal.count);
  expect(normal.phases).toBe(normal.count);
  expect(normal.colors).toBeGreaterThan(4);
  expect(normal.intensities).toBeGreaterThan(4);
  expect(normal.image).toBe("none");
  expect(normal.snow).toBe("sift");
  expect(normal.star).toBe("tree-star-glow");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(bulbs.first()).toHaveCSS("animation-name", "none");
  await expect(scene.locator(".tree-star")).toHaveCSS("animation-name", "none");
  await expect(scene.locator("picture img")).toHaveCSS(
    "animation-name",
    "none",
  );
});
