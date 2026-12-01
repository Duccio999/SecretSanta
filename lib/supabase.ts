import { createClient } from "@supabase/supabase-js";
import { readRetryAfter } from "./auth-feedback";

const projectUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
export const configured = Boolean(projectUrl && publishableKey);
export const googleEnabled =
  configured && process.env.NEXT_PUBLIC_ENABLE_GOOGLE_AUTH === "true";

type AuthAttempt = { path: "otp" | "verify"; retryAt?: number };
let authAttempt: AuthAttempt | undefined;

const observedFetch: typeof fetch = async (input, init) => {
  const attempt = authAttempt;
  const resource = input instanceof Request ? input.url : String(input);
  const response = await fetch(input, init);
  if (
    attempt &&
    resource.split("?")[0] === `${projectUrl?.replace(/\/$/, "")}/auth/v1/${attempt.path}`
  ) {
    attempt.retryAt = readRetryAfter(response.headers.get("retry-after"));
  }
  return response;
};

export const supabase =
  projectUrl && publishableKey
    ? createClient(projectUrl, publishableKey, {
        global: { fetch: observedFetch },
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
          flowType: "implicit",
        },
      })
    : null;

async function observeAuthAttempt(
  path: AuthAttempt["path"],
  request: (client: NonNullable<typeof supabase>) => Promise<{ error: unknown }>,
) {
  if (!supabase || authAttempt) throw Error("Auth request unavailable");
  const attempt: AuthAttempt = { path };
  authAttempt = attempt;
  try {
    const { error } = await request(supabase);
    return { error, retryAt: attempt.retryAt };
  } finally {
    authAttempt = undefined;
  }
}

export function sendAccessEmail(email: string, redirect: string) {
  return observeAuthAttempt("otp", ({ auth }) =>
    auth.signInWithOtp({ email, options: { emailRedirectTo: redirect } }),
  );
}

export function verifyAccessCode(email: string, token: string) {
  return observeAuthAttempt("verify", ({ auth }) =>
    auth.verifyOtp({ email, token, type: "email" }),
  );
}
