import { createClient } from "@supabase/supabase-js";
import { readRetryAfter } from "./auth-feedback";

const projectUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
export const configured = Boolean(projectUrl && publishableKey);
export const googleEnabled =
  configured && process.env.NEXT_PUBLIC_ENABLE_GOOGLE_AUTH === "true";

type EmailAttempt = { retryAt?: number };
let emailAttempt: EmailAttempt | undefined;

const observedFetch: typeof fetch = async (input, init) => {
  const attempt = emailAttempt;
  const resource = input instanceof Request ? input.url : String(input);
  const response = await fetch(input, init);
  if (
    attempt &&
    resource.split("?")[0] === `${projectUrl?.replace(/\/$/, "")}/auth/v1/otp`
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

export async function sendAccessEmail(email: string, redirect: string) {
  if (!supabase || emailAttempt) throw Error("Email request unavailable");
  const attempt: EmailAttempt = {};
  emailAttempt = attempt;
  try {
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: redirect },
    });
    return { error, retryAt: attempt.retryAt };
  } finally {
    emailAttempt = undefined;
  }
}
