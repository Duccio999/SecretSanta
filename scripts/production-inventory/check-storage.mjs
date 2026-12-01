const ref = process.env.SUPABASE_PROJECT_REF;
if (!/^[a-z0-9]{20}$/.test(ref ?? "")) throw Error("Riferimento progetto Supabase non valido");

const candidates = new Set([
  process.env.SUPABASE_STORAGE_ADMIN_KEY,
  process.env.SUPABASE_SECRET_KEY,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
].filter(Boolean));
if (!candidates.size) {
  console.log("::notice::Nessuna chiave amministrativa Storage configurata nei secret accessibili.");
}

for (const key of candidates) {
  const headers = { apikey: key };
  if (!key.startsWith("sb_secret_")) {
    try {
      const claims = JSON.parse(Buffer.from(key.split(".")[1], "base64url").toString("utf8"));
      if (claims.role !== "service_role" || claims.ref !== ref) continue;
    } catch { continue; }
    headers.Authorization = `Bearer ${key}`;
  }
  const response = await fetch(`https://${ref}.supabase.co/storage/v1/bucket/avatars`, {
    headers, redirect: "error", signal: AbortSignal.timeout(20000),
  });
  const result = response.ok ? await response.json() : null;
  if (result?.id === "avatars" && result.public === false) {
    console.log("::notice::Accesso amministrativo al bucket privato avatars verificato in sola lettura.");
    break;
  }
  console.log(`::notice::Verifica Storage senza accesso confermato, HTTP ${response.status}.`);
}
