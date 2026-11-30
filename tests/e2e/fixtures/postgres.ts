import { execFile } from "node:child_process";
import { createHmac } from "node:crypto";
import { promisify } from "node:util";
import type { BrowserContext } from "@playwright/test";

const exec = promisify(execFile);
const groupName = "Natale QA";
export const testOrigin = "http://127.0.0.1:3300";
export const dbName = "sottolalbero_browser_qa";
const postgrestOrigin = "http://127.0.0.1:3311";
const fixtureKey = "only-a-local-fixture-signing-key-40-bytes";
export const fixtureEmailCode = "012345";
export const people = Array.from({ length: 7 }, (_, index) => ({
  id: "90000000-0000-4000-8000-" + String(index + 1).padStart(12, "0"),
  name: ["Arianna", "Bruno", "Chiara", "Diego", "Elisa", "Fabio", "Estraneo"][
    index
  ],
  email: `persona-${index + 1}@example.test`,
}));

function quote(value: unknown) {
  return "'" + String(value ?? "").replaceAll("'", "''") + "'";
}

export async function sql(query: string, viewer?: string) {
  const statement = viewer
    ? `set role authenticated; set request.jwt.claim.sub = ${quote(viewer)}; ${query}`
    : query;
  const { stdout } = await exec("docker", [
    "exec",
    "sottolalbero-db",
    "psql",
    "-XqAt",
    "-U",
    "postgres",
    "-d",
    dbName,
    "-v",
    "ON_ERROR_STOP=1",
    "-c",
    statement,
  ]);
  return stdout.trim();
}

export async function seed() {
  if (process.env.SOTTOLALBERO_POSTGRES_E2E !== "1")
    throw Error("Isolated PostgreSQL test is opt-in.");
  await sql("select count(*) from auth.users");
  await sql(`delete from events where name = ${quote(groupName)} and organizer_id = ${quote(people[0].id)};
    insert into auth.users (id) values ${people.map((person) => `(${quote(person.id)})`).join(",")} on conflict do nothing;`);
}

function testAccessToken(person: (typeof people)[number]) {
  const header = Buffer.from(
    JSON.stringify({ alg: "HS256", typ: "JWT" }),
  ).toString("base64url");
  const claims = Buffer.from(
    JSON.stringify({
      sub: person.id,
      role: "authenticated",
      exp: Math.floor(Date.now() / 1000) + 3600,
    }),
  ).toString("base64url");
  const data = `${header}.${claims}`;
  return `${data}.${createHmac("sha256", fixtureKey).update(data).digest("base64url")}`;
}

export function mockInboxLink(
  redirect: string,
  person: (typeof people)[number],
) {
  const url = new URL(redirect);
  if (url.origin !== testOrigin)
    throw Error("Test links must stay on loopback.");
  // Email verification navigates to a fresh document even when the query matches.
  url.searchParams.set("qa_callback", String(Date.now()));
  url.hash = new URLSearchParams({
    access_token: testAccessToken(person),
    refresh_token: `test-refresh:${person.id}`,
    token_type: "bearer",
    expires_in: "3600",
    type: "magiclink",
  }).toString();
  return url.href;
}

export type RefreshFixture = {
  requests: number;
  received?: string;
  pause?: Promise<void>;
  reject?: boolean;
};

export async function installGateway(
  context: BrowserContext,
  inbox: Map<string, string>,
  photos: Map<string, Buffer>,
  refresh?: RefreshFixture,
) {
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (
      url.origin !== testOrigin ||
      !/^\/(auth|rest|storage)\/v1\//.test(url.pathname)
    )
      return route.continue();
    const result = (data: unknown, status = 200) =>
      route.fulfill({ status, json: data });
    const request = route.request();
    const body =
      request.method() === "POST" &&
      request.headers()["content-type"]?.startsWith("application/json")
        ? request.postDataJSON()
        : {};
    const bearer = request.headers().authorization?.split(".")[1];
    const viewer =
      bearer &&
      people.find((person) => {
        try {
          return (
            JSON.parse(Buffer.from(bearer, "base64url").toString()).sub ===
            person.id
          );
        } catch {
          return false;
        }
      });

    if (url.pathname === "/auth/v1/otp") {
      const redirect = url.searchParams.get("redirect_to");
      if (!redirect || !people.some(({ email }) => body.email === email))
        return result({ msg: "Unknown test account" }, 400);
      inbox.set(body.email, redirect);
      return result({});
    }
    if (url.pathname === "/auth/v1/verify") {
      const person = people.find(({ email }) => email === body.email);
      if (!person || body.token !== fixtureEmailCode || body.type !== "email" || !inbox.delete(person.email))
        return result({ error_code: "otp_expired" }, 403);
      return result({
        access_token: testAccessToken(person),
        refresh_token: `test-refresh:${person.id}`,
        token_type: "bearer",
        expires_in: 3600,
        user: { id: person.id, email: person.email, aud: "authenticated" },
      });
    }
    if (url.pathname === "/auth/v1/token" && url.searchParams.get("grant_type") === "refresh_token") {
      const token: string = body.refresh_token ?? "";
      const person = people.find(({ id }) => token === `test-refresh:${id}` || token === `test-rotated:${id}`);
      if (refresh) {
        refresh.requests++;
        refresh.received = token;
        await refresh.pause;
      }
      if (!person || refresh?.reject)
        return result({ code: "refresh_token_not_found", msg: "Invalid test refresh token" }, 400);
      return result({
        access_token: testAccessToken(person),
        refresh_token: `test-rotated:${person.id}`,
        token_type: "bearer",
        expires_in: 3600,
        user: { id: person.id, email: person.email, aud: "authenticated" },
      });
    }
    if (url.pathname.startsWith("/storage/v1/object/qa/")) {
      const path = url.pathname.slice("/storage/v1/object/qa/".length);
      const content = photos.get(path);
      return content
        ? route.fulfill({ contentType: "image/jpeg", body: content })
        : result({ message: "Test photo not found" }, 404);
    }
    if (!viewer) return result({ message: "Test session required" }, 401);
    if (url.pathname === "/auth/v1/user")
      return result({
        id: viewer.id,
        email: viewer.email,
        aud: "authenticated",
      });
    if (url.pathname === "/auth/v1/logout") return result({});
    if (url.pathname === "/storage/v1/object/sign/avatars")
      return result(
        body.paths.flatMap((file: string) =>
          photos.has(file)
            ? [{ path: file, signedURL: `/object/qa/${file}` }]
            : [],
        ),
      );
    if (url.pathname.startsWith("/storage/v1/object/sign/avatars/")) {
      const path = url.pathname.slice(
        "/storage/v1/object/sign/avatars/".length,
      );
      return result({ signedURL: `/object/qa/${path}` });
    }
    if (url.pathname.startsWith("/storage/v1/object/avatars/")) {
      const path = url.pathname.slice("/storage/v1/object/avatars/".length);
      const bytes = request.postDataBuffer();
      if (!bytes || !path.endsWith(viewer.id + ".jpg"))
        return result({ message: "Invalid test file" }, 400);
      const start = bytes.indexOf(Buffer.from([0xff, 0xd8]));
      const end = bytes.lastIndexOf(Buffer.from([0xff, 0xd9]));
      if (start < 0 || end < start)
        return result({ message: "Test upload is not JPEG" }, 400);
      photos.set(path, bytes.subarray(start, end + 2));
      return result({ Key: "avatars/" + path, Id: viewer.id });
    }

    if (url.pathname.startsWith("/rest/v1/")) {
      const api = new URL(
        url.pathname.slice("/rest/v1".length) + url.search,
        postgrestOrigin,
      );
      const upstream = await route.fetch({ url: api.href, maxRedirects: 0 });
      return route.fulfill({ response: upstream });
    }
    return result({ message: "Unknown fixture route" }, 404);
  });
}
