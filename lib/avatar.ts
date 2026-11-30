import type { SupabaseClient } from "@supabase/supabase-js";

export const avatarBucket = "avatars";
export const signedAvatarSeconds = 600;
export const avatarLimit = 2 * 1024 * 1024;

export type AvatarStage = "prepare" | "session" | "upload" | "link" | "preview";
export type AvatarDraft = {
  blob: Blob;
  preview: string;
  checkpoint: "new" | "uploaded" | "linked";
};

export const avatarProgress: Record<AvatarStage, string> = {
  prepare: "Preparo il ritaglio…",
  session: "Verifico l’accesso…",
  upload: "Carico la foto…",
  link: "Collego la foto al tuo profilo…",
  preview: "Verifico l’anteprima…",
};

export class AvatarError extends Error {
  constructor(
    public readonly stage: AvatarStage,
    message: string,
    public readonly code?: string,
  ) {
    super(message);
    this.name = "AvatarError";
  }
}

function failure(stage: AvatarStage, error: unknown): AvatarError {
  const source =
    error && typeof error === "object"
      ? (error as {
          code?: unknown;
          status?: unknown;
          statusCode?: unknown;
          message?: unknown;
        })
      : {};
  const rawCode = typeof source.code === "string" ? source.code : "";
  const code =
    /^(?:[0-9A-Z]{5,12}|[a-z]+(?:_[a-z]+)+)$/.test(rawCode) ||
    rawCode === "NoSuchBucket"
      ? rawCode
      : undefined;
  const parsedStatus = Number(source.status ?? source.statusCode);
  const status =
    Number.isInteger(parsedStatus) && parsedStatus >= 100 && parsedStatus < 600
      ? parsedStatus
      : undefined;
  const detail = typeof source.message === "string" ? source.message : "";
  // No email, path, signed URL, server message or credentials are logged.
  console.warn("Salvataggio foto", { phase: stage, code, status });

  const sessionMissing =
    status === 401 ||
    code === "session_not_found" ||
    code === "PGRST301" ||
    code === "bad_jwt" ||
    code === "refresh_token_not_found";
  if (stage === "session" || sessionMissing) {
    const authMessage =
      sessionMissing || /session.*missing|jwt expired/i.test(detail)
        ? "L’accesso è scaduto. Accedi di nuovo prima di riprovare."
        : "Non riesco a verificare l’accesso. Controlla la connessione e riprova.";
    return new AvatarError(stage, authMessage, code);
  }
  if (stage === "upload") {
    if (
      status === 404 ||
      code === "NoSuchBucket" ||
      /bucket not found/i.test(detail)
    ) {
      return new AvatarError(
        stage,
        "Lo spazio per le foto non è disponibile. Avvisa chi organizza il gruppo.",
        code,
      );
    }
    if (
      status === 403 ||
      code === "42501" ||
      /row.level security|access denied/i.test(detail)
    ) {
      return new AvatarError(
        stage,
        "Non hai il permesso di caricare la foto in questo gruppo. Riapri il gruppo e riprova.",
        code,
      );
    }
    if (
      status === 413 ||
      status === 415 ||
      /mime type|exceeded the maximum/i.test(detail)
    ) {
      return new AvatarError(
        stage,
        "Il servizio non ha accettato il file. Prova a scegliere un’altra foto.",
        code,
      );
    }
    return new AvatarError(
      stage,
      "La foto non è stata caricata. Controlla la connessione e riprova.",
      code,
    );
  }
  if (stage === "link") {
    if (code === "42702" || code === "PGRST202" || code === "42883") {
      return new AvatarError(
        stage,
        "La foto è stata caricata, ma il servizio non riesce a collegarla al tuo profilo. Avvisa chi organizza il gruppo: puoi riprovare il collegamento senza ricaricare il file.",
        code,
      );
    }
    return new AvatarError(
      stage,
      "La foto è stata caricata, ma non è ancora collegata al tuo profilo. Riprova il collegamento.",
      code,
    );
  }
  return new AvatarError(
    stage,
    "La foto è collegata al profilo, ma l’anteprima privata non è ancora disponibile. Riprova a mostrarla.",
    code,
  );
}

export async function saveAvatar(
  client: SupabaseClient,
  eventId: string,
  userId: string,
  draft: AvatarDraft,
  progress: (stage: AvatarStage) => void,
) {
  const path = `${eventId}/${userId}.jpg`;
  const bucket = client.storage.from(avatarBucket);
  let stage: AvatarStage = "session";
  progress(stage);
  try {
    const {
      data: { user },
      error: authError,
    } = await client.auth.getUser();
    if (authError) throw authError;
    if (!user || user.id !== userId) {
      throw new AvatarError(
        "session",
        "L’account è cambiato. Riapri il gruppo con il tuo accesso.",
      );
    }

    if (draft.checkpoint === "new") {
      stage = "upload";
      progress(stage);
      const { error } = await bucket.upload(path, draft.blob, {
        contentType: "image/jpeg",
        cacheControl: "0",
        upsert: true,
      });
      if (error) throw error;
      draft.checkpoint = "uploaded";
    }

    if (draft.checkpoint === "uploaded") {
      stage = "link";
      progress(stage);
      const { error } = await client.rpc("set_photo", { event_id: eventId });
      if (error) throw error;
      const { data, error: readError } = await client.rpc("group_members", {
        event_id: eventId,
      });
      if (readError) throw readError;
      if (
        !Array.isArray(data) ||
        !data.some(
          (member) => member.user_id === userId && member.photo_path === path,
        )
      ) {
        throw new AvatarError(
          "link",
          "La foto è stata caricata, ma il collegamento al profilo non è stato confermato. Riprova il collegamento.",
        );
      }
      draft.checkpoint = "linked";
    }

    stage = "preview";
    progress(stage);
    const { data, error } = await bucket.createSignedUrl(
      path,
      signedAvatarSeconds,
    );
    if (error) throw error;
    if (!data?.signedUrl)
      throw new AvatarError(
        "preview",
        "La foto è collegata, ma non è stato possibile aprire l’anteprima privata.",
      );
    return { path, url: data.signedUrl };
  } catch (error) {
    if (error instanceof AvatarError) throw error;
    throw failure(stage, error);
  }
}
