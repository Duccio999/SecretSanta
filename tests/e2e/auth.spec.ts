import { expect, test, type Page } from "@playwright/test";

test.describe("accesso con Auth simulata e richieste contate", () => {
  test.skip(
    process.env.SOTTOLALBERO_AUTH_E2E !== "1",
    "Richiede una build con la fixture Auth locale.",
  );

  async function enterInvite(page: Page) {
    await page.goto("/?invito=INVITO123");
    await page.getByLabel("Nome o soprannome").fill("Ada");
    await page.getByRole("button", { name: "Continua con email" }).click();
    await page.getByLabel("La tua email").fill("ada@example.test");
  }

  test("un invio, conferma e nuovo link solo su richiesta esplicita", async ({
    page,
  }) => {
    let sends = 0;
    await page.route("**/auth/v1/otp?*", async (route) => {
      const redirect = new URL(route.request().url()).searchParams.get(
        "redirect_to",
      );
      expect(redirect).toMatch(/\/accesso\/invito\/INVITO123$/);
      expect(route.request().postDataJSON().email).toBe("ada@example.test");
      sends++;
      await new Promise((resolve) => setTimeout(resolve, 350));
      await route.fulfill({ json: {} });
    });
    await enterInvite(page);
    expect(sends).toBe(0);
    await page.locator(".auth-access form").evaluate((form) => {
      for (let index = 0; index < 3; index++)
        (form as HTMLFormElement).requestSubmit();
    });
    await expect(
      page.getByRole("button", { name: "Invio in corso…" }),
    ).toBeDisabled();
    await expect(
      page.getByRole("heading", { name: "Controlla la tua email." }),
    ).toBeVisible();
    expect(sends).toBe(1);
    await expect(page.getByText(/Spam o Indesiderata/)).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Invia un nuovo link" }),
    ).toHaveCount(0);
    await page.getByRole("button", { name: "Non trovi l’email?" }).click();
    await page.getByRole("button", { name: "Invia un nuovo link" }).click();
    await expect.poll(() => sends).toBe(2);
  });

  test("rate limit localizzato con countdown soltanto se fornito", async ({
    page,
  }) => {
    let sends = 0;
    await page.route("**/auth/v1/otp?*", (route) => {
      sends++;
      return route.fulfill({
        status: 429,
        headers: {
          "content-type": "application/json",
          ...(sends === 1 ? {} : { "retry-after": "4" }),
        },
        json: {
          code: "over_email_send_rate_limit",
          msg: "email rate limit exceeded",
        },
      });
    });
    await enterInvite(page);
    const send = page.getByRole("button", { name: "Invia il link di accesso" });
    await send.click();
    await expect(
      page.getByRole("alert").filter({ hasText: "temporaneamente al limite" }),
    ).toBeVisible();
    await expect(page.getByText("email rate limit exceeded")).toHaveCount(0);
    await expect(
      page.getByText(/Puoi richiedere un altro link tra/),
    ).toHaveCount(0);
    await send.click();
    await expect(send).toBeDisabled();
    await expect(
      page.getByText(/Puoi richiedere un altro link tra/),
    ).toBeVisible();
    await expect(send).toBeEnabled({ timeout: 7000 });
    expect(sends).toBe(2);
    await page.getByRole("button", { name: "Torna al modulo" }).click();
    await expect(page.getByLabel("Codice d’invito")).toHaveValue("INVITO123");
    await expect(page.getByLabel("Nome o soprannome")).toHaveValue("Ada");
  });

  test("il callback scaduto si riprende e Google mantiene l’invito", async ({
    page,
  }) => {
    let googleRedirect: string | null = "";
    await page.route("**/auth/v1/authorize?*", async (route) => {
      const path = new URL(route.request().url());
      expect(path.searchParams.get("provider")).toBe("google");
      googleRedirect = path.searchParams.get("redirect_to");
      await route.fulfill({
        contentType: "text/html",
        body: "<h1>Pagina Google simulata</h1>",
      });
    });
    await page.goto(
      "/?invito=INVITO123#error=access_denied&error_code=otp_expired&error_description=private_text",
    );
    await expect(
      page.getByRole("alert").filter({ hasText: "Il link è scaduto" }),
    ).toBeVisible();
    await expect(page).toHaveURL(/\?invito=INVITO123$/);
    await expect(page.getByText("private_text")).toHaveCount(0);
    await page.getByRole("button", { name: "Continua con Google" }).click();
    await expect(
      page.getByRole("heading", { name: "Pagina Google simulata" }),
    ).toBeVisible();
    expect(googleRedirect).toMatch(/\/accesso\/invito\/INVITO123$/);
  });

  test("un callback scaduto mantiene il codice nel percorso e ignora destinazioni esterne", async ({ page }) => {
    let destination = "";
    await page.route("**/auth/v1/otp?*", async (route) => {
      destination = new URL(route.request().url()).searchParams.get("redirect_to") || "";
      await route.fulfill({ json: {} });
    });
    await page.goto("/accesso/invito/ABCD1234?invito=ALTERATO&next=https%3A%2F%2Fexample.invalid#error=access_denied&error_code=otp_expired");
    await expect(page.getByRole("alert").filter({ hasText: "Il link è scaduto" })).toBeVisible();
    await page.getByLabel("La tua email").fill("ada@example.test");
    await page.getByRole("button", { name: "Invia il link di accesso" }).click();
    await expect(page.getByRole("heading", { name: "Controlla la tua email." })).toBeVisible();
    expect(destination).toBe(new URL("/accesso/invito/ABCD1234", page.url()).href);
    await page.getByRole("button", { name: "Torna al modulo" }).click();
    await expect(page.getByLabel("Codice d’invito")).toHaveValue("ABCD1234");
    await expect(page.getByRole("heading", { name: "Porta il Natale con te." })).toHaveCount(0);
  });

  test("un codice malformato mostra un messaggio senza aprire la homepage", async ({ page, request }) => {
    const path = "/accesso/invito/codice-non-valido";
    const response = await request.get(path);
    expect(response.headers()["x-robots-tag"]).toBe("noindex, nofollow");
    expect(response.headers()["referrer-policy"]).toBe("no-referrer");
    expect(response.headers()["cache-control"]).toContain("no-store");
    await page.goto(path);
    await expect(page.getByRole("alert").filter({ hasText: "Il link d’invito non è valido" })).toBeVisible();
    await expect(page.getByLabel("Codice d’invito")).toHaveValue("");
  });
});
