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
  await page
    .getByLabel("Scegli dalla galleria")
    .setInputFiles({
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
