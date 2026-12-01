import { test } from "node:test";
import assert from "node:assert/strict";
import {
  describeAuthFailure,
  emailCooldownFromEnv,
  getAuthCallbackError,
  readRetryAfter,
} from "../lib/auth-feedback";

const now = Date.parse("2026-11-30T12:00:00Z");

test("uses only known waiting times for mail rate limits", () => {
  const global = {
    status: 429,
    code: "over_email_send_rate_limit",
    message: "email rate limit exceeded",
  };
  const noDeadline = describeAuthFailure(global, undefined, now);
  assert.match(noDeadline.message, /temporaneamente al limite/);
  assert.deepEqual(noDeadline.cooldown, {
    scope: "project", until: now + 30_000, local: true,
  });
  const deadline = readRetryAfter("75", now);
  assert.equal(deadline, now + 75000);
  assert.deepEqual(describeAuthFailure(global, deadline, now).cooldown, {
    scope: "project",
    until: now + 75000,
  });
  assert.equal(
    readRetryAfter("Mon, 30 Nov 2026 12:00:15 GMT", now),
    now + 15000,
  );
  assert.equal(readRetryAfter("0", now), undefined);
  assert.equal(readRetryAfter("invalid", now), undefined);
});

test("address-specific retry does not impose a block for other addresses", () => {
  const failure = describeAuthFailure(
    {
      status: 429,
      code: "over_email_send_rate_limit",
      message:
        " For security purposes, you can only request this after 21 seconds. ",
    },
    undefined,
    now,
  );
  assert.deepEqual(failure.cooldown, { scope: "email", until: now + 21000 });
  assert.equal(emailCooldownFromEnv(undefined), 60);
  assert.equal(emailCooldownFromEnv("60"), 60);
  assert.equal(emailCooldownFromEnv("0"), 0);
  assert.equal(emailCooldownFromEnv("-60"), 60);
});

test("verification limit and expired email code are distinct from send limits", () => {
  const limited = describeAuthFailure({ status: 429 }, now + 8_000, now, "verify");
  assert.match(limited.message, /troppe verifiche/);
  assert.deepEqual(limited.cooldown, { scope: "verification", until: now + 8_000 });
  const expired = describeAuthFailure({ code: "otp_expired" }, undefined, now, "verify");
  assert.match(expired.message, /Codice non valido, scaduto o già usato/);
  assert.equal(expired.expired, true);
  assert.equal(expired.cooldown, undefined);
});

test("unknown and SMTP failures do not reveal backend text", () => {
  const raw = "SMTP authentication failed: private provider error ID";
  const forUser = describeAuthFailure({ status: 500, message: raw }).message;
  assert.match(forUser, /servizio di accesso/);
  assert.ok(!forUser.includes(raw));
  assert.ok(!describeAuthFailure({ message: raw }).message.includes(raw));
});

test("an expired callback keeps the invite and discards the backend diagnostic", () => {
  const url = new URL(
    "https://sottolalbero.example/?invito=ABC123#error=access_denied&error_code=otp_expired&error_description=hidden",
  );
  assert.deepEqual(getAuthCallbackError(url), { code: "otp_expired" });
  assert.equal(url.href, "https://sottolalbero.example/?invito=ABC123");
  assert.match(describeAuthFailure({ code: "otp_expired" }).message, /scaduto/);
});
