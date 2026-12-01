"use client";
import { useState, useEffect, useRef, FormEvent } from "react";
import { type User } from "@supabase/supabase-js";
import {
  Gift,
  ArrowUpRight,
  ArrowRight,
  Plus,
  X,
  Copy,
  Check,
  Sparkles,
  CalendarDays,
  MapPin,
  Users,
  ChevronLeft,
  Share2,
} from "lucide-react";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import Photo from "./photo";
import {
  AvatarError,
  avatarBucket,
  saveAvatar,
  signedAvatarSeconds,
} from "@/lib/avatar";
import AuthAccess from "./auth-access";
import { InstallApp, usePwaInstallation } from "./pwa-install";
import { Brand, Landing } from "./scene";
import { GiftReveal, unwrapDuration, type Recipient } from "./gift-reveal";
import { Ornament, OrnamentPicker } from "./ornaments";
import {
  supabase,
  configured,
  googleEnabled,
  sendAccessEmail,
  verifyAccessCode,
} from "@/lib/supabase";
import {
  describeAuthFailure,
  emailCooldownFromEnv,
  getAuthCallbackError,
  readSendPauses,
  saveSendPauses,
  type AuthFeedback,
  type AuthPause,
  type SendPauses,
} from "@/lib/auth-feedback";
import {
  invitePattern,
  inviteCallbackPath,
  normalizeInvite,
  readRoute,
  routePath,
  type Route,
} from "@/lib/navigation";
type Event = {
  id: string;
  name: string;
  exchange_date: string;
  budget: number;
  location: string;
  description: string;
  rules: string;
  invite_code: string;
  organizer_id: string;
  status: string;
};
type Member = {
  user_id: string;
  name: string;
  avatar: string;
  viewed: boolean;
  photo_path?: string;
  photo_url?: string;
};
const demo: Event = {
  id: "demo",
  name: "Natale con i soliti",
  exchange_date: "2026-12-24",
  budget: 25,
  location: "A casa di Giulia",
  description: "Stesse persone, nuove sorprese. Ci vediamo sotto l’albero!",
  rules: "Un pensiero scelto con cura. Niente buoni regalo!",
  invite_code: "DEMO",
  organizer_id: "demo",
  status: "open",
};
const demoMembers: Member[] = [
  "Giulia",
  "Lorenzo",
  "Sofia",
  "Matteo",
  "Alice",
  "Tu",
].map((name, i) => ({
  user_id: String(i),
  name,
  avatar: ["🎄", "🦊", "⭐", "🧣", "🍊", "🎁"][i],
  viewed: false,
}));
type FormDraft = Record<string, string>;
type Intent = "create" | "join" | "";
const draftKey = "sottolalbero:form";
const configuredEmailCooldown = emailCooldownFromEnv(
  process.env.NEXT_PUBLIC_AUTH_EMAIL_COOLDOWN_SECONDS,
);
const expiredSessionCodes = new Set([
  "refresh_token_not_found",
  "refresh_token_already_used",
  "session_expired",
  "session_not_found",
]);

function readDraft(intent: Intent, invite: string) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(draftKey) || "null");
    if (
      saved?.intent === intent &&
      (intent !== "join" || saved.invite === invite)
    ) {
      return saved.values as FormDraft;
    }
  } catch {}
  return {};
}

export default function Sottolalbero({ initialRoute }: { initialRoute: Route }) {
  const [opening, setOpening] = useState(false);
  const [route, setRoute] = useState(initialRoute);
  const activeRoute = useRef(initialRoute);
  const [modal, setModal] = useState("");
  const [event, setEvent] = useState<Event>(demo);
  const [members, setMembers] = useState<Member[]>(demoMembers);
  const [email, setEmail] = useState("");
  const [user, setUser] = useState<User | null>(null);
  const uid = user?.id || "";
  const identity = useRef("");
  const [authReady, setAuthReady] = useState(!configured);
  const [authProblem, setAuthProblem] = useState(false);
  const retryAuth = useRef<() => void>(null);
  const [loadedGroup, setLoadedGroup] = useState("");
  const [groupProblem, setGroupProblem] = useState<{
    key: string;
    unavailable: boolean;
  } | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");
  const [avatar, setAvatar] = useState("🎄");
  const [draft, setDraft] = useState<FormDraft>({});
  const [intent, setIntent] = useState<Intent>("");
  const [lastEmail, setLastEmail] = useState<{
    email: string;
    context: string;
    sentAt: number;
  }>();
  const [authFeedback, setAuthFeedback] = useState<AuthFeedback>();
  const [authPending, setAuthPending] = useState<"email" | "google" | "verify" | null>(
    null,
  );
  const pendingAccess = useRef(false);
  const [sendPauses, setSendPauses] = useState<SendPauses>(() => ({ emails: new Map() }));
  const [verifyPause, setVerifyPause] = useState<AuthPause>();
  const [result, setResult] = useState<{
    scope: string;
    data: Recipient;
  } | null>(null);
  const [seen, setSeen] = useState(false);
  const [wishes, setWishes] = useState("");
  const [wishesLoaded, setWishesLoaded] = useState(true);
  const wishesEdited = useRef(false);
  const [mine, setMine] = useState<Event[]>([]);
  const [groupsLoading, setGroupsLoading] = useState(true);
  const [groupsError, setGroupsError] = useState(false);
  const [groupsAttempt, setGroupsAttempt] = useState(0);
  const [copied, setCopied] = useState(false);
  const [inviteLink, setInviteLink] = useState("");
  const [exFrom, setExFrom] = useState("");
  const [exTo, setExTo] = useState("");
  const reduced = useReducedMotion();
  const mayShowInstall = route.kind === "home" && authReady && !modal && !busy && !opening && !notice;
  const pwa = usePwaInstallation(mayShowInstall);
  const groupId = route.kind === "group" ? route.id : "";
  const groupKey = groupId && uid ? `${uid}:${groupId}` : "";
  const groupLoaded = Boolean(
    groupKey && loadedGroup === groupKey && event.id === groupId,
  );
  const protectedRoute = route.kind === "group" || route.kind === "groups";
  const screen =
    route.kind === "demo" || groupLoaded
      ? "group"
      : protectedRoute && (route.kind === "group" || !["groups", "install"].includes(modal) || !uid)
        ? "restore"
        : "home";
  const isDemo = event.id === "demo";
  const organizer = isDemo || uid === event.organizer_id;
  const resultScope = `${isDemo ? "demo" : uid}:${event.id}:${event.invite_code}`;
  const recipient =
    event.status === "drawn" && result?.scope === resultScope
      ? result.data
      : null;
  const activeScope = useRef(resultScope);
  const operation = useRef({ pending: false, revision: 0 });
  const signedPhotos = useRef(
    new Map<string, { url: string; expires: number }>(),
  );

  useEffect(() => {
    activeScope.current = resultScope;
    try {
      setSeen(
        !isDemo &&
          sessionStorage.getItem(`sottolalbero:opened:${resultScope}`) === "1",
      );
    } catch {
      setSeen(false);
    }
  }, [isDemo, resultScope]);

  useEffect(() => {
    setSendPauses(readSendPauses());
  }, []);

  useEffect(() => {
    const restoreRoute = () =>
      applyRoute(readRoute(new URLSearchParams(location.search), location.pathname));
    restoreRoute();
    window.addEventListener("popstate", restoreRoute);
    return () => window.removeEventListener("popstate", restoreRoute);
  }, []);

  useEffect(() => {
    if (!supabase) return;
    const { auth } = supabase;
    const initialUrl = new URL(location.href);
    const cleanUrl = new URL(initialUrl);
    const callbackError = getAuthCallbackError(cleanUrl);
    const fragment = new URLSearchParams(initialUrl.hash.slice(1));
    const hasTokens = fragment.has("access_token") || fragment.has("refresh_token");
    if (hasTokens) cleanUrl.hash = "";
    let alive = true;
    let revision = 0;
    let callbackPending = Boolean(callbackError || hasTokens);

    function acceptSession(next: User | null) {
      if ((next?.id || "") !== identity.current) {
        identity.current = next?.id || "";
        activeScope.current = "";
        operation.current.revision++;
        signedPhotos.current.clear();
        setLoadedGroup("");
        setMine([]);
        setLastEmail(undefined);
        setEmail("");
        setMembers((previous) => previous === demoMembers ? previous : []);
        setResult(null);
        setWishes("");
        setOpening(false);
        setAuthFeedback(undefined);
      }
      setUser(next);
      setAuthProblem(false);
      setAuthReady(true);
    }

    const { data } = auth.onAuthStateChange((kind, session) => {
      // INITIAL_SESSION reports null for both a missing session and a failed refresh.
      if (!alive || kind === "INITIAL_SESSION") return;
      revision++;
      acceptSession(session?.user ?? null);
    });

    async function restore() {
      const started = revision;
      setAuthReady(false);
      setAuthProblem(false);
      try {
        const {
          data: { session },
          error,
        } = await auth.getSession();
        if (!alive) return;
        if (callbackPending) {
          callbackPending = false;
          if (location.href === initialUrl.href) {
            history.replaceState(null, "", cleanUrl);
            if (!session && (callbackError || hasTokens)) {
              const current = readRoute(cleanUrl.searchParams, cleanUrl.pathname);
              setIntent(
                current.kind === "join" || current.kind === "create" ? current.kind : "",
              );
              setAuthFeedback(describeAuthFailure(callbackError ?? error));
              setModal("login");
            }
          }
        }
        if (started !== revision) return;
        if (
          error &&
          !expiredSessionCodes.has(error.code || "") &&
          error.name !== "AuthSessionMissingError"
        ) {
          setAuthProblem(true);
          return;
        }
        acceptSession(session?.user ?? null);
      } catch {
        if (alive && started === revision) setAuthProblem(true);
      }
    }

    retryAuth.current = () => void restore();
    void restore();
    return () => {
      alive = false;
      data.subscription.unsubscribe();
      retryAuth.current = null;
    };
  }, []);

  useEffect(() => {
    if (!authReady) return;
    if (route.kind === "groups") {
      setModal(uid ? "groups" : "login");
    } else if (route.kind === "group") {
      setModal((current) => uid ? (current === "login" ? "" : current) : "login");
    } else if (uid) {
      setModal((current) => current === "login" ? (route.kind === "create" || route.kind === "join" ? route.kind : "") : current);
    }
  }, [authReady, route, uid]);

  useEffect(() => {
    if (!groupKey || groupLoaded || groupProblem?.key === groupKey || !supabase) return;
    const cancel = new AbortController();
    void supabase
      .from("events")
      .select("*")
      .eq("id", groupId)
      .abortSignal(cancel.signal)
      .maybeSingle()
      .then(({ data, error }) => {
        if (
          cancel.signal.aborted ||
          activeRoute.current !== route ||
          identity.current !== uid
        ) return;
        if (!error && data) presentGroup(data, uid);
        else setGroupProblem({ key: groupKey, unavailable: !error });
      });
    return () => cancel.abort();
  }, [route, groupId, groupKey, groupLoaded, groupProblem, uid]);

  useEffect(() => {
    if (!supabase || !uid || route.kind !== "join" || !route.invite) return;
    const cancel = new AbortController();
    void supabase
      .from("events")
      .select("*")
      .eq("invite_code", route.invite)
      .abortSignal(cancel.signal)
      .maybeSingle()
      .then(({ data, error }) => {
        if (
          !cancel.signal.aborted &&
          activeRoute.current === route &&
          identity.current === uid &&
          !error && data
        ) {
          openGroup(data, true);
        }
      });
    return () => cancel.abort();
  }, [route, uid]);

  useEffect(() => {
    if (modal !== "groups" || !uid || !supabase) return;
    const client = supabase;
    const cancel = new AbortController();
    setGroupsLoading(true);
    setGroupsError(false);
    void client
      .from("events")
      .select("*")
      .order("created_at", { ascending: false })
      .abortSignal(cancel.signal)
      .then(({ data, error }) => {
        if (cancel.signal.aborted || identity.current !== uid) return;
        setGroupsLoading(false);
        if (error) setGroupsError(true);
        else setMine(data || []);
      });
    return () => cancel.abort();
  }, [modal, uid, groupsAttempt]);

  useEffect(() => {
    if (screen !== "group" || isDemo || !supabase || !uid) return;
    const client = supabase;
    const cancel = new AbortController();
    void client
      .rpc("get_my_wishes", { event_id: event.id })
      .abortSignal(cancel.signal)
      .then(({ data, error }) => {
        if (cancel.signal.aborted) return;
        if (!error && !wishesEdited.current) setWishes(data ?? "");
        setWishesLoaded(!error);
      });
    let refreshing = false;
    async function refresh() {
      if (refreshing || operation.current.pending || document.hidden) return;
      refreshing = true;
      const current = operation.current.revision;
      const stillCurrent = () =>
        !cancel.signal.aborted &&
        identity.current === uid &&
        current === operation.current.revision &&
        !operation.current.pending;
      try {
        const [group, people] = await Promise.all([
          client
            .from("events")
            .select("*")
            .eq("id", event.id)
            .abortSignal(cancel.signal)
            .maybeSingle(),
          client
            .rpc("group_members", { event_id: event.id })
            .abortSignal(cancel.signal),
        ]);
        if (!stillCurrent()) return;
        if (!group.error && !group.data) {
          setLoadedGroup("");
          setGroupProblem({ key: `${uid}:${event.id}`, unavailable: true });
          setMembers([]);
          setResult(null);
          return;
        }
        if (group.data) setEvent(group.data);
        if (!people.data) return;
        const entries = people.data as Member[];
        const missing = entries.flatMap(({ photo_path }) => {
          if (
            !photo_path ||
            (signedPhotos.current.get(photo_path)?.expires ?? 0) > Date.now()
          )
            return [];
          return [photo_path];
        });
        if (missing.length) {
          const { data } = await client.storage
            .from(avatarBucket)
            .createSignedUrls(missing, signedAvatarSeconds);
          if (!stillCurrent()) return;
          data?.forEach(({ path, signedUrl }) => {
            if (path && signedUrl)
              signedPhotos.current.set(path, {
                url: signedUrl,
                expires: Date.now() + 510000,
              });
          });
        }
        if (stillCurrent())
          setMembers(
            entries.map((member) => ({
              ...member,
              photo_url: member.photo_path
                ? signedPhotos.current.get(member.photo_path)?.url
                : undefined,
            })),
          );
      } finally {
        refreshing = false;
      }
    }
    void refresh();
    const timer = window.setInterval(() => void refresh(), 5000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      cancel.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [screen, event.id, isDemo, uid]);

  function applyRoute(next: Route) {
    activeRoute.current = next;
    activeScope.current = "";
    operation.current.revision++;
    setRoute(next);
    setLoadedGroup("");
    setGroupProblem(null);
    setModal("");
    setIntent("");
    setNotice("");
    if (next.kind === "create" || next.kind === "join") {
      const invite = next.kind === "join" ? next.invite : "";
      const restored = readDraft(next.kind, invite);
      setCode(invite);
      setDraft(restored);
      setAvatar(restored.avatar || "🎄");
      setModal(next.kind);
    } else if (next.kind === "demo") {
      presentGroup(demo, "");
    }
  }

  function navigate(next: Route, replace = false) {
    const path = routePath(next);
    if (`${location.pathname}${location.search}${location.hash}` !== path) {
      if (replace) history.replaceState(null, "", path);
      else history.pushState(null, "", path);
    }
    applyRoute(next);
  }

  function closeModal() {
    if (modal === "install" && route.kind === "groups") {
      setModal("groups");
    } else if (route.kind === "groups" || route.kind === "create" || route.kind === "join") {
      navigate({ kind: "home" }, true);
    } else {
      setModal("");
    }
  }

  useEffect(() => {
    if (modal === "install" && pwa.installed) closeModal();
  }, [modal, pwa.installed, route]);

  function showLogin(next: Intent = "") {
    setIntent(next);
    setAuthFeedback(undefined);
    setNotice("");
    setModal("login");
  }

  function message(error: unknown) {
    const detail =
      error instanceof Error
        ? error.message
        : typeof error === "object" && error && "message" in error
          ? String(error.message)
          : "";
    if (/invalid path|failed to fetch|network/i.test(detail)) {
      setNotice(
        "Il servizio non è raggiungibile. Controlla la connessione e riprova tra poco.",
      );
    } else if (
      /rate limit|over_email_send_rate_limit|Troppe richieste/i.test(detail)
    ) {
      setNotice(
        "Hai fatto troppe richieste. Aspetta qualche minuto prima di riprovare.",
      );
    } else {
      setNotice(detail || "Operazione non riuscita. Riprova.");
    }
  }

  async function run(fn: () => Promise<void>) {
    if (operation.current.pending) return;
    operation.current.pending = true;
    operation.current.revision += 1;
    setBusy(true);
    setNotice("");
    try {
      await fn();
    } catch (error) {
      message(error);
    } finally {
      operation.current.pending = false;
      setBusy(false);
    }
  }

  function requireBackend(next: Intent, values: FormDraft) {
    if (!supabase)
      throw Error(
        "I gruppi reali richiedono la configurazione Supabase. Puoi esplorare la demo.",
      );
    if (uid && identity.current === uid) return true;
    setDraft(values);
    try {
      sessionStorage.setItem(
        draftKey,
        JSON.stringify({ intent: next, invite: normalizeInvite(code), values }),
      );
    } catch {}
    if (next === "join") navigate({ kind: "join", invite: normalizeInvite(code) }, true);
    showLogin(next);
    return false;
  }

  const normalizedEmail = email.trim().toLowerCase();
  const accessContext = intent === "join"
    ? routePath({ kind: "join", invite: normalizeInvite(code) })
    : routePath(route);
  const sentEmail =
    lastEmail?.context === accessContext ? lastEmail.email : undefined;

  function accessRedirect() {
    const path = intent === "join" || route.kind === "join"
      ? inviteCallbackPath(code)
      : accessContext;
    return new URL(path, location.origin).href;
  }

  function sendPauseFor(address: string) {
    const specific = sendPauses.emails.get(address);
    return (sendPauses.project?.until ?? 0) > (specific?.until ?? 0)
      ? sendPauses.project
      : specific;
  }

  function rememberSendPause(scope: "project" | "email", address: string, pause: AuthPause) {
    const next = { ...sendPauses, emails: new Map(sendPauses.emails) };
    if (scope === "project") next.project = pause;
    else next.emails.set(address, pause);
    saveSendPauses(next);
    setSendPauses(next);
  }

  async function runAccess(
    method: "email" | "google" | "verify",
    request: () => Promise<void>,
  ) {
    if (pendingAccess.current) return;
    pendingAccess.current = true;
    setAuthPending(method);
    setAuthFeedback(undefined);
    setNotice("");
    try {
      await request();
    } catch (error) {
      setAuthFeedback(describeAuthFailure(error, undefined, Date.now(), method === "verify" ? "verify" : "send"));
    } finally {
      pendingAccess.current = false;
      setAuthPending(null);
    }
  }

  async function login(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const address = sentEmail || normalizedEmail;
    if (!supabase || !address || (sendPauseFor(address)?.until ?? 0) > Date.now()) return;

    await runAccess("email", async () => {
      const { error, retryAt } = await sendAccessEmail(address, accessRedirect());
      if (error) {
        const feedback = describeAuthFailure(error, retryAt, Date.now(), "send");
        const pause = feedback.cooldown;
        if (pause?.scope === "project" || pause?.scope === "email")
          rememberSendPause(pause.scope, address, pause);
        setAuthFeedback(feedback);
        return;
      }
      const sentAt = Date.now();
      const until = Math.max(retryAt ?? 0, sentAt + configuredEmailCooldown * 1000);
      if (until > sentAt) rememberSendPause("email", address, { until });
      setLastEmail({ email: address, context: accessContext, sentAt });
    });
  }

  async function verifyEmailCode(token: string) {
    const address = sentEmail || normalizedEmail;
    if (!supabase || !address || !/^[0-9]{6,10}$/.test(token) || (verifyPause?.until ?? 0) > Date.now()) return;
    await runAccess("verify", async () => {
      const { error, retryAt } = await verifyAccessCode(address, token);
      if (!error) return;
      const feedback = describeAuthFailure(error, retryAt, Date.now(), "verify");
      if (feedback.cooldown) setVerifyPause(feedback.cooldown);
      setAuthFeedback(feedback);
    });
  }

  async function loginWithGoogle() {
    const client = supabase;
    if (!client || !googleEnabled) return;
    await runAccess("google", async () => {
      const { error } = await client.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: accessRedirect() },
      });
      if (error) throw error;
    });
  }

  function presentGroup(group: Event, viewer: string) {
    activeScope.current = `${group.id === "demo" ? "demo" : viewer}:${group.id}:${group.invite_code}`;
    setLoadedGroup(viewer && group.id !== "demo" ? `${viewer}:${group.id}` : "");
    setEvent(group);
    setMembers(group.id === "demo" ? demoMembers : []);
    wishesEdited.current = false;
    setWishes("");
    setWishesLoaded(group.id === "demo");
    setResult(null);
    try {
      setSeen(
        group.id !== "demo" &&
          sessionStorage.getItem(
            `sottolalbero:opened:${activeScope.current}`,
          ) === "1",
      );
    } catch {
      setSeen(false);
    }
    setExFrom("");
    setExTo("");
    setCopied(false);
    setModal("");
  }

  function openGroup(group: Event, replace = false) {
    if (group.id === "demo") {
      navigate({ kind: "demo" });
    } else if (uid && identity.current === uid) {
      navigate({ kind: "group", id: group.id }, replace);
      presentGroup(group, uid);
    }
  }

  function finishEnrollment(group: Event) {
    try {
      sessionStorage.removeItem(draftKey);
    } catch {}
    setDraft({});
    setCode("");
    openGroup(group, true);
  }

  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const values = Object.fromEntries(
      new FormData(e.currentTarget),
    ) as FormDraft;
    await run(async () => {
      if (!requireBackend("create", values)) return;
      const { data, error } = await supabase!.rpc("create_event", {
        event_name: values.name,
        member_name: values.organizer,
        event_date: values.date,
        event_budget: Number(values.budget),
        event_location: values.location,
        event_description: values.description,
        event_rules: values.rules,
      });
      if (error) throw error;
      if (!data?.id) throw Error("Non è stato possibile creare il gruppo.");
      finishEnrollment(data);
      setNotice("Il gruppo è pronto. Puoi invitare i partecipanti.");
    });
  }

  async function join(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const values = Object.fromEntries(
      new FormData(e.currentTarget),
    ) as FormDraft;
    await run(async () => {
      const invite = normalizeInvite(code);
      if (!invitePattern.test(invite))
        throw Error("Controlla il codice d’invito.");
      if (!requireBackend("join", values)) return;
      const { data, error } = await supabase!.rpc("join_event", {
        code: invite,
        member_name: values.name,
        member_avatar: avatar,
      });
      if (error?.message === "Iscrizioni chiuse")
        throw Error("Le iscrizioni a questo gruppo sono chiuse. Contatta chi lo organizza.");
      if (error) throw error;
      if (!data?.id)
        throw Error("Invito non disponibile. Il codice potrebbe essere errato o scaduto. Chiedi a chi organizza il gruppo di inviarti quello aggiornato.");
      finishEnrollment(data);
      setNotice(
        "Ora fai parte del gruppo. Puoi aggiungere una foto o scrivere i tuoi desideri.",
      );
    });
  }

  async function draw() {
    await run(async () => {
      if (!isDemo) {
        const { error } = await supabase!.rpc("draw_event", {
          event_id: event.id,
        });
        if (error) throw error;
      }
      setEvent({ ...event, status: "drawn" });
      setModal("");
      setNotice(
        "Estrazione completata. Ogni partecipante può aprire il suo regalo.",
      );
    });
  }

  async function reveal(animate: boolean) {
    await run(async () => {
      const data = isDemo
        ? {
            name: "Giulia",
            avatar: "🎄",
            wishes:
              "Un buon romanzo, tè alla cannella e qualcosa fatto a mano. Adoro il verde bosco.",
          }
        : await getRecipient(event.id);
      if (activeScope.current !== resultScope) return;
      if (animate && !reduced) {
        setOpening(true);
        await new Promise((resolve) =>
          window.setTimeout(resolve, unwrapDuration),
        );
        setOpening(false);
      }
      if (activeScope.current !== resultScope) return;
      setResult({ scope: resultScope, data });
      setSeen(true);
      if (isDemo)
        setMembers((items) =>
          items.map((member) =>
            member.name === "Tu" ? { ...member, viewed: true } : member,
          ),
        );
      if (!isDemo) {
        try {
          sessionStorage.setItem(`sottolalbero:opened:${resultScope}`, "1");
        } catch {}
      }
    });
  }

  async function getRecipient(eventId: string): Promise<Recipient> {
    const { data, error } = await supabase!.rpc("my_recipient", {
      event_id: eventId,
    });
    if (error) throw error;
    if (!data) throw Error("Il destinatario non è ancora disponibile.");
    if (data.photo_path) {
      const { data: url } = await supabase!.storage
        .from(avatarBucket)
        .createSignedUrl(data.photo_path, signedAvatarSeconds);
      data.photo_url = url?.signedUrl;
    }
    return data;
  }

  function share() {
    if (isDemo) return setNotice("La demo usa solo dati fittizi.");
    const url = new URL("/", location.origin);
    url.searchParams.set("invito", event.invite_code);
    setInviteLink(url.href);
    setCopied(false);
    setModal("share");
  }

  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(inviteLink);
      setCopied(true);
    } catch {
      const field = document.querySelector<HTMLInputElement>("#invite-link");
      field?.select();
      setNotice("Copia il link dal campo selezionato.");
    }
  }

  async function nativeShare() {
    try {
      await navigator.share({
        title: event.name,
        text: "Ti aspettiamo sotto l’albero!",
        url: inviteLink,
      });
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError"))
        setNotice("Puoi ancora copiare il link o aprirlo in WhatsApp.");
    }
  }

  async function manage(
    operation: string,
    payload: Record<string, unknown> = {},
  ) {
    await run(async () => {
      if (isDemo) {
        setNotice("Questa azione è disponibile nei gruppi reali.");
        return;
      }
      const { error } = await supabase!.rpc("manage_event", {
        event_id: event.id,
        operation,
        payload,
      });
      if (error) throw error;
      if (operation === "delete") {
        setMine((items) => items.filter((item) => item.id !== event.id));
        navigate({ kind: "home" }, true);
        setMembers([]);
        setResult(null);
        setModal("");
        setNotice("Gruppo eliminato.");
      } else if (operation === "remove") {
        setMembers((items) =>
          items.filter((item) => item.user_id !== payload.user_id),
        );
      } else if (["reset", "close", "reopen"].includes(operation)) {
        const { data } = await supabase!
          .from("events")
          .select("*")
          .eq("id", event.id)
          .single();
        if (data) setEvent(data);
        if (operation === "reset") setResult(null);
        setModal("");
        setNotice(
          operation === "reset"
            ? "Estrazione annullata. Avvisa il gruppo e condividi il nuovo invito."
            : "Stato delle iscrizioni aggiornato.",
        );
      } else setNotice("Modifiche salvate.");
    });
  }

  useEffect(() => {
    if (!modal) return;
    const previous = document.activeElement as HTMLElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document
      .querySelector<HTMLButtonElement>(".modal-close")
      ?.focus({ preventScroll: true });
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeModal();
      if (e.key === "Tab") {
        const nodes = Array.from(
          document.querySelectorAll<HTMLElement>(
            ".modal button:not(:disabled),.modal input,.modal textarea,.modal select,.modal a[href]",
          ),
        ).filter(
          (node) =>
            !node.matches(":disabled") &&
            node.tabIndex >= 0 &&
            node.getClientRects().length > 0,
        );
        const first = nodes[0],
          last = nodes.at(-1);
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener("keydown", handler);
    return () => {
      document.removeEventListener("keydown", handler);
      document.body.style.overflow = previousOverflow;
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, [modal, route]);
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [screen, groupId]);

  const days = Math.max(
    0,
    Math.ceil(
      (new Date(event.exchange_date + "T00:00:00").getTime() - Date.now()) /
        86400000,
    ),
  );
  return (
    <>
      <header
        className={
          screen === "home" ? "site-header site-header--night" : "site-header"
        }
      >
        <Brand />
        <nav aria-label="Navigazione principale">
          {screen === "home" && <a href="#come-funziona">Come funziona</a>}
          <button
            disabled={configured && !authReady && !authProblem}
            onClick={() => configured ? navigate({ kind: "groups" }) : showLogin()}
          >
            {uid ? "I miei Secret Santa" : "Accedi"} <ArrowUpRight size={15} />
          </button>
        </nav>
      </header>
      <AnimatePresence mode="wait">
        {screen === "home" ? (
          <motion.main key="home" initial={false} animate={{ opacity: 1 }}>
            <Landing
              create={() => navigate({ kind: "create" })}
              join={() => navigate({ kind: "join", invite: "" })}
              demo={() => openGroup(demo)}
            />
          </motion.main>
        ) : screen === "restore" ? (
          <main key="restore" className="session-page">
            <section className="session-panel">
              <Gift size={28} strokeWidth={1.5} aria-hidden />
              {authProblem ? (
                <>
                  <h1>Controlliamo la connessione.</h1>
                  <p>Il servizio di accesso è momentaneamente irraggiungibile.</p>
                  <button className="primary" onClick={() => retryAuth.current?.()}>
                    Riprova <ArrowRight size={17} />
                  </button>
                </>
              ) : groupProblem?.key === groupKey ? (
                <>
                  <h1>{groupProblem.unavailable ? "Gruppo non disponibile." : "Il gruppo non si è caricato."}</h1>
                  {groupProblem.unavailable ? (
                    <p>Il gruppo potrebbe essere stato rimosso o appartenere a un altro account.</p>
                  ) : (
                    <button className="primary" onClick={() => setGroupProblem(null)}>Riprova</button>
                  )}
                  <button className="text-button" onClick={() => navigate({ kind: "groups" })}>
                    I miei Secret Santa <ArrowRight size={16} />
                  </button>
                </>
              ) : authReady && !uid ? (
                <>
                  <h1>{route.kind === "groups" ? "I miei Secret Santa" : "Il tuo gruppo ti aspetta."}</h1>
                  <p>{configured ? "Accedi con l’email che usi per i tuoi gruppi." : "L’accesso ai gruppi è momentaneamente indisponibile."}</p>
                  {configured && (
                    <button className="primary" onClick={() => showLogin()}>
                      Accedi <ArrowRight size={17} />
                    </button>
                  )}
                </>
              ) : (
                <div role="status" className="session-progress">
                  <h1>{authReady ? "Ritroviamo il tuo gruppo." : "Stiamo ritrovando la tua sessione."}</h1>
                  <span className="session-indicator" aria-hidden />
                </div>
              )}
            </section>
          </main>
        ) : (
          <motion.main
            key="group"
            className="group-page"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
          >
            <button className="text-button" onClick={() => navigate({ kind: "home" })}>
              <ChevronLeft size={16} /> Torna all’inizio
            </button>
            {isDemo && (
              <div className="demo-banner">
                Gruppo dimostrativo · Dati fittizi, nessun invito reale{" "}
                <button onClick={() => navigate({ kind: "create" })}>
                  Crea il tuo <ArrowUpRight size={14} />
                </button>
              </div>
            )}
            <section className="group-hero">
              <div>
                <div className="eyebrow">
                  {days === 0
                    ? "È IL MOMENTO DI SCAMBIARE I REGALI"
                    : event.status === "drawn"
                      ? "IL SEGRETO È PRONTO"
                      : event.status === "closed"
                        ? "ISCRIZIONI CHIUSE"
                        : "ISCRIZIONI APERTE"}
                </div>
                <h1>{event.name}</h1>
                <p>{event.description}</p>
                <div className="event-meta">
                  <span>
                    <CalendarDays size={17} />
                    {new Date(
                      event.exchange_date + "T12:00:00",
                    ).toLocaleDateString("it-IT", {
                      day: "numeric",
                      month: "long",
                    })}
                  </span>
                  <span>
                    <Gift size={17} />€{event.budget} a pensiero
                  </span>
                  {event.location && (
                    <span>
                      <MapPin size={17} />
                      {event.location}
                    </span>
                  )}
                </div>
              </div>
              <div className="countdown">
                <strong>{days}</strong>
                <span>GIORNI ALLA MERAVIGLIA</span>
              </div>
            </section>
            {organizer && !isDemo && (
              <div className="organizer-actions">
                <button
                  className="text-button"
                  onClick={() => setModal("settings")}
                >
                  Impostazioni del gruppo <ArrowUpRight size={15} />
                </button>
                <button
                  className="text-button"
                  onClick={() => {
                    const text = encodeURIComponent(
                      `Promemoria: ${event.name}, ${event.exchange_date}. Budget €${event.budget}. Ti aspettiamo!`,
                    );
                    window.open(
                      `https://wa.me/?text=${text}`,
                      "_blank",
                      "noopener,noreferrer",
                    );
                  }}
                >
                  Promemoria WhatsApp <Share2 size={15} />
                </button>
              </div>
            )}
            <div className="group-columns">
              <section>
                <div className="section-heading">
                  <h2>
                    La bella compagnia <small>{members.length}</small>
                  </h2>
                  <button className="text-button" onClick={() => share()}>
                    {copied ? <Check size={16} /> : <Share2 size={16} />} Invita
                  </button>
                </div>
                <div className="members">
                  {members.map((m) => (
                    <div className="member" key={m.user_id}>
                      <Ornament
                        value={m.avatar}
                        photo={m.photo_url}
                        name={m.name}
                      />
                      <b>{m.name}</b>
                      {organizer && event.status === "drawn" && (
                        <small>
                          {m.viewed ? "Sorpresa aperta" : "In attesa"}
                        </small>
                      )}
                      {organizer &&
                        !isDemo &&
                        event.status === "open" &&
                        m.user_id !== uid && (
                          <button
                            className="remove-member"
                            aria-label={`Rimuovi ${m.name}`}
                            onClick={() => {
                              if (
                                window.confirm(
                                  `Rimuovere ${m.name} dal gruppo?`,
                                )
                              )
                                manage("remove", { user_id: m.user_id });
                            }}
                          >
                            <X size={12} />
                          </button>
                        )}
                    </div>
                  ))}
                </div>
                <section className="rules">
                  <h3>Le regole del gruppo</h3>
                  <p>
                    {event.rules ||
                      "Rispettiamo il budget e scegliamo con il cuore."}
                  </p>
                </section>
                <form
                  className="wish-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    run(async () => {
                      if (!isDemo) {
                        const { error } = await supabase!.rpc("save_wishes", {
                          event_id: event.id,
                          content: wishes,
                        });
                        if (error) throw error;
                      }
                      setNotice(
                        "Lista dei desideri salvata" +
                          (isDemo ? " nella demo." : "."),
                      );
                    });
                  }}
                >
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => setModal("photo")}
                  >
                    Scegli o scatta la tua foto <Plus size={14} />
                  </button>
                  <h3>La tua letterina</h3>
                  <p>La leggerà soltanto chi ti farà il regalo.</p>
                  <textarea
                    aria-label="I tuoi desideri"
                    value={wishes}
                    onChange={(e) => {
                      wishesEdited.current = true;
                      setWishes(e.target.value);
                    }}
                    maxLength={3000}
                    placeholder="Idee regalo, hobby, colori, taglie… e cosa evitare."
                  />
                  <button
                    className="secondary"
                    disabled={busy || (!wishesLoaded && !wishesEdited.current)}
                  >
                    Salva i desideri <Check size={16} />
                  </button>
                </form>
                {organizer && !isDemo && event.status === "open" && (
                  <form
                    className="rules"
                    onSubmit={(e) => {
                      e.preventDefault();
                      run(async () => {
                        const { error } = await supabase!.rpc("add_exclusion", {
                          event_id: event.id,
                          giver: exFrom,
                          recipient: exTo,
                        });
                        if (error) throw error;
                        setNotice("Esclusione aggiunta.");
                      });
                    }}
                  >
                    <h3>Chi non può regalare a chi?</h3>
                    <select
                      required
                      aria-label="Chi regala"
                      value={exFrom}
                      onChange={(e) => setExFrom(e.target.value)}
                    >
                      <option value="">Chi regala</option>
                      {members.map((m) => (
                        <option key={m.user_id} value={m.user_id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                    <select
                      required
                      aria-label="Destinatario escluso"
                      value={exTo}
                      onChange={(e) => setExTo(e.target.value)}
                    >
                      <option value="">Destinatario escluso</option>
                      {members.map((m) => (
                        <option key={m.user_id} value={m.user_id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                    <button className="secondary">Aggiungi esclusione</button>
                    <button
                      type="button"
                      className="text-button"
                      onClick={() => manage("clear_exclusions")}
                    >
                      Azzera esclusioni
                    </button>
                    <p>
                      Per un’esclusione reciproca aggiungi anche la direzione
                      inversa.
                    </p>
                  </form>
                )}
              </section>
              <GiftReveal
                drawn={event.status === "drawn"}
                busy={busy}
                opening={opening}
                recipient={recipient}
                seen={
                  seen ||
                  members.some(
                    (member) => member.user_id === uid && member.viewed,
                  )
                }
                budget={event.budget}
                organizer={organizer}
                memberCount={members.length}
                onDraw={() => setModal("draw")}
                onReveal={reveal}
              />
            </div>
          </motion.main>
        )}
      </AnimatePresence>
      <footer>
        <Brand />
        <nav aria-label="Informazioni e installazione">
          {!pwa.installed && (
            <button disabled={opening || busy} onClick={() => setModal("install")}>
              Installa l’app
            </button>
          )}
          <button onClick={() => setModal("privacy")}>
            Privacy e informazioni
          </button>
        </nav>
      </footer>
      {pwa.showReminder ? (
        <aside
          className="install-banner"
          role="dialog"
          aria-label="Installa Sottolalbero"
          onKeyDown={(event) => { if (event.key === "Escape") pwa.postpone(); }}
        >
          <InstallApp platform={pwa.platform} install={pwa.install} onLater={pwa.postpone} onDone={() => {}} />
        </aside>
      ) : pwa.updated && mayShowInstall && (
        <div className="app-update">
          <p role="status">Aggiornamento disponibile.</p>
          <button className="text-button" onClick={() => location.reload()}>Ricarica</button>
        </div>
      )}
      {notice && (
        <div className="notice" role="status">
          {notice}
          <button aria-label="Chiudi messaggio" onClick={() => setNotice("")}>
            <X size={16} />
          </button>
        </div>
      )}
      {modal && (modal === "install" || screen !== "restore" || (modal === "login" && authReady && !uid)) && (
        <div className="modal-backdrop" onClick={closeModal}>
          <section
            role="dialog"
            aria-modal="true"
            aria-label={
              modal === "create" ? "Organizza un Secret Santa" : "Sottolalbero"
            }
            className="modal"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="modal-close"
              aria-label="Chiudi"
              onClick={closeModal}
            >
              <X />
            </button>
            <div className="eyebrow">SOTTOLALBERO</div>
            {authProblem && (modal === "create" || modal === "join") && (
              <div className="access-feedback" role="alert">
                <p>Il servizio di accesso è momentaneamente irraggiungibile.</p>
                <button className="text-button" onClick={() => retryAuth.current?.()}>Riprova</button>
              </div>
            )}
            {modal === "install" ? (
              <InstallApp
                platform={pwa.platform}
                install={pwa.install}
                onLater={() => { pwa.postpone(); closeModal(); }}
                onDone={closeModal}
              />
            ) : modal === "create" ? (
              <>
                <h2>
                  Cominciamo da <em>voi.</em>
                </h2>
                <p>Un gruppo, una data, qualcosa di bello da aspettare.</p>
                <form onSubmit={create}>
                  <label>
                    Nome del gruppo
                    <input
                      name="name"
                      defaultValue={draft.name}
                      required
                      maxLength={100}
                      placeholder="Natale con i soliti"
                    />
                  </label>
                  <label>
                    Il tuo nome
                    <input
                      name="organizer"
                      autoComplete="nickname"
                      defaultValue={draft.organizer}
                      required
                      maxLength={60}
                      placeholder="Come ti chiamano gli amici?"
                    />
                  </label>
                  <div className="form-row">
                    <label>
                      Data dello scambio
                      <input
                        name="date"
                        defaultValue={draft.date}
                        type="date"
                        required
                        min={new Date().toISOString().slice(0, 10)}
                      />
                    </label>
                    <label>
                      Budget (€)
                      <input
                        name="budget"
                        type="number"
                        min="1"
                        max="10000"
                        defaultValue={draft.budget || "25"}
                        required
                      />
                    </label>
                  </div>
                  <label>
                    Dove? <small>facoltativo</small>
                    <input
                      name="location"
                      defaultValue={draft.location}
                      maxLength={200}
                      placeholder="A casa, in ufficio, ovunque sia Natale"
                    />
                  </label>
                  <label>
                    Un messaggio per il gruppo
                    <textarea
                      name="description"
                      defaultValue={draft.description}
                      maxLength={1000}
                      placeholder="Stesse persone, nuove sorprese."
                    />
                  </label>
                  <label>
                    Le vostre regole
                    <textarea
                      name="rules"
                      defaultValue={draft.rules}
                      maxLength={2000}
                      placeholder="Un pensiero scelto con cura…"
                    />
                  </label>
                  <button className="primary" disabled={busy || !authReady}>
                    {uid || !configured
                      ? "Crea il gruppo"
                      : "Continua con email"}{" "}
                    <ArrowRight size={17} />
                  </button>
                  {configured && !uid && (
                    <p className="form-help">
                      Al prossimo passaggio accederai per continuare.
                    </p>
                  )}
                </form>
              </>
            ) : modal === "login" ? (
              <AuthAccess
                email={email}
                onEmail={(value) => {
                  setEmail(value);
                  setAuthFeedback(undefined);
                }}
                sentEmail={sentEmail}
                sentAt={sentEmail ? lastEmail?.sentAt : undefined}
                feedback={authFeedback}
                sendPause={sendPauseFor(sentEmail || normalizedEmail)}
                verifyPause={verifyPause}
                pending={authPending}
                configured={configured}
                googleEnabled={googleEnabled}
                onSubmit={login}
                onVerify={verifyEmailCode}
                onGoogle={loginWithGoogle}
                onChangeAddress={() => {
                  setLastEmail(undefined);
                  setAuthFeedback(undefined);
                }}
                onBack={intent ? () => setModal(intent) : undefined}
              />
            ) : modal === "join" ? (
              <>
                <h2>
                  C’è posto anche <em>per te.</em>
                </h2>
                {route.kind === "join" && route.invalid && !code && (
                  <p className="access-feedback" role="alert">
                    Il link d’invito non è valido. Inserisci il codice corretto o chiedi un nuovo link.
                  </p>
                )}
                <form onSubmit={join}>
                  <label>
                    Codice d’invito
                    <input
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                      required
                      maxLength={32}
                      placeholder="Il codice ricevuto dagli amici"
                    />
                  </label>
                  <label>
                    Nome o soprannome
                    <input
                      name="name"
                      autoComplete="nickname"
                      defaultValue={draft.name}
                      required
                      maxLength={60}
                    />
                  </label>
                  <OrnamentPicker value={avatar} onChange={setAvatar} />
                  <button disabled={busy || !authReady} className="primary">
                    {uid || !configured
                      ? "Entra nel gruppo"
                      : "Continua con email"}{" "}
                    <ArrowRight size={17} />
                  </button>
                </form>
              </>
            ) : modal === "share" ? (
              <>
                <h2>
                  Invita al <em>gruppo.</em>
                </h2>
                <p>Chi apre il link può iscriversi con la propria email.</p>
                <label htmlFor="invite-link">Link d’invito</label>
                <input
                  id="invite-link"
                  readOnly
                  value={inviteLink}
                  onFocus={(e) => e.target.select()}
                />
                <div className="share-actions">
                  <button className="secondary" onClick={copyInvite}>
                    {copied ? <Check size={17} /> : <Copy size={17} />}{" "}
                    {copied ? "Copiato" : "Copia link"}
                  </button>
                  <a
                    className="secondary"
                    href={`https://wa.me/?text=${encodeURIComponent(inviteLink)}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    WhatsApp <ArrowUpRight size={16} />
                  </a>
                  {typeof navigator !== "undefined" && "share" in navigator && (
                    <button className="text-button" onClick={nativeShare}>
                      <Share2 size={17} /> Altre opzioni
                    </button>
                  )}
                </div>
              </>
            ) : modal === "draw" ? (
              <>
                <h2>
                  Pronti per <em>la magia?</em>
                </h2>
                <p>
                  L’estrazione chiude le iscrizioni. Tutti ricevono un solo
                  nome, rispettando le esclusioni. Non si può ripetere per
                  sbaglio.
                </p>
                <button className="primary" disabled={busy} onClick={draw}>
                  Conferma l’estrazione <Sparkles size={17} />
                </button>
              </>
            ) : modal === "photo" ? (
              <Photo
                onSave={async (draft, progress) => {
                  if (isDemo) {
                    setMembers((items) =>
                      items.map((member) =>
                        member.name === "Tu"
                          ? { ...member, photo_url: draft.preview }
                          : member,
                      ),
                    );
                    setModal("");
                    return;
                  }
                  if (!supabase || !uid) {
                    throw new AvatarError(
                      "session",
                      "Accedi di nuovo prima di salvare la foto.",
                    );
                  }
                  if (operation.current.pending) {
                    throw new AvatarError(
                      "session",
                      "Aspetta che l’operazione in corso finisca e riprova.",
                    );
                  }

                  operation.current.pending = true;
                  operation.current.revision += 1;
                  try {
                    const photo = await saveAvatar(
                      supabase,
                      event.id,
                      uid,
                      draft,
                      progress,
                    );
                    if (activeScope.current !== resultScope) return;
                    signedPhotos.current.set(photo.path, {
                      url: photo.url,
                      expires: Date.now() + 510000,
                    });
                    setMembers((items) =>
                      items.map((member) =>
                        member.user_id === uid
                          ? {
                              ...member,
                              photo_path: photo.path,
                              photo_url: draft.preview,
                            }
                          : member,
                      ),
                    );
                    setModal((current) => (current === "photo" ? "" : current));
                    setNotice("Foto salvata.");
                  } finally {
                    operation.current.pending = false;
                  }
                }}
              />
            ) : modal === "settings" ? (
              <>
                <h2>
                  Il vostro <em>Natale.</em>
                </h2>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    const payload = Object.fromEntries(f.entries());
                    run(async () => {
                      if (isDemo)
                        throw Error(
                          "Impostazioni disponibili per i gruppi reali.",
                        );
                      const { error } = await supabase!.rpc("manage_event", {
                        event_id: event.id,
                        operation: "edit",
                        payload,
                      });
                      if (error) throw error;
                      setEvent({
                        ...event,
                        ...payload,
                        budget: Number(payload.budget),
                      } as Event);
                      setModal("");
                    });
                  }}
                >
                  <label>
                    Nome del gruppo
                    <input
                      name="name"
                      defaultValue={event.name}
                      required
                      maxLength={100}
                    />
                  </label>
                  <label>
                    Data dello scambio
                    <input
                      type="date"
                      name="exchange_date"
                      defaultValue={event.exchange_date}
                      required
                    />
                  </label>
                  <label>
                    Budget (€)
                    <input
                      name="budget"
                      type="number"
                      min="1"
                      max="10000"
                      defaultValue={event.budget}
                      required
                    />
                  </label>
                  <label>
                    Luogo
                    <input
                      name="location"
                      defaultValue={event.location}
                      maxLength={200}
                    />
                  </label>
                  <label>
                    Descrizione
                    <textarea
                      name="description"
                      defaultValue={event.description}
                      maxLength={1000}
                    />
                  </label>
                  <label>
                    Regole
                    <textarea
                      name="rules"
                      defaultValue={event.rules}
                      maxLength={2000}
                    />
                  </label>
                  <button disabled={busy} className="primary">
                    Salva modifiche
                  </button>
                </form>
                {event.status !== "drawn" && (
                  <button
                    className="text-button"
                    onClick={() =>
                      manage(event.status === "open" ? "close" : "reopen")
                    }
                  >
                    {event.status === "open"
                      ? "Chiudi le iscrizioni"
                      : "Riapri le iscrizioni"}
                  </button>
                )}
                {event.status === "drawn" && (
                  <button
                    className="text-button danger"
                    onClick={() => setModal("reset")}
                  >
                    Annulla l’estrazione e riapri le iscrizioni
                  </button>
                )}
                <button
                  className="text-button danger"
                  onClick={() => setModal("delete")}
                >
                  Elimina definitivamente il gruppo
                </button>
              </>
            ) : modal === "reset" || modal === "delete" ? (
              <>
                <h2>
                  {modal === "reset" ? "Ricominciare?" : "Salutare il gruppo?"}
                </h2>
                <p>
                  {modal === "reset"
                    ? "Gli abbinamenti precedenti saranno cancellati e il codice invito cambierà. Prima di confermare, avvisa tutti i partecipanti tramite WhatsApp: potrebbero aver già acquistato un regalo."
                    : "Tutti i partecipanti, desideri, esclusioni e abbinamenti di questo gruppo saranno eliminati. Questa azione è definitiva."}
                </p>
                <button
                  disabled={busy}
                  className="primary"
                  onClick={() =>
                    manage(modal === "reset" ? "reset" : "delete", {
                      confirmation: "RESET",
                    })
                  }
                >
                  Conferma {modal === "reset" ? "annullamento" : "eliminazione"}
                </button>
                <button
                  className="text-button"
                  onClick={() => setModal("settings")}
                >
                  Torna indietro
                </button>
              </>
            ) : modal === "groups" ? (
              <>
                <h2>I miei <em>Secret Santa</em></h2>
                {user?.email && <p>Connesso come <strong>{user.email}</strong></p>}
                {groupsLoading ? (
                  <p role="status">Carico i tuoi gruppi…</p>
                ) : groupsError ? (
                  <button className="text-button" onClick={() => setGroupsAttempt((attempt) => attempt + 1)}>
                    Riprova a caricare i gruppi
                  </button>
                ) : mine.length ? (
                  mine.map((g) => (
                    <button
                      className="group-link"
                      key={g.id}
                      onClick={() => openGroup(g)}
                    >
                      {g.name}
                      <ArrowRight size={17} />
                    </button>
                  ))
                ) : (
                  <p>
                    Non hai ancora gruppi. Il primo potrebbe essere bellissimo.
                  </p>
                )}
                <button className="primary" onClick={() => navigate({ kind: "create" })}>
                  Crea un gruppo <Plus size={17} />
                </button>
                <button
                  className="text-button"
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      const { error } = await supabase!.auth.signOut({ scope: "local" });
                      if (error) throw error;
                      try { sessionStorage.removeItem(draftKey); } catch {}
                      navigate({ kind: "home" }, true);
                    })
                  }
                >
                  Esci
                </button>
                {!pwa.installed && (
                  <button className="text-button" onClick={() => setModal("install")}>
                    Installa l’app
                  </button>
                )}
              </>
            ) : (
              <>
                <h2>
                  Le sorprese restano <em>private.</em>
                </h2>
                <p>
                  Conserviamo email di accesso, nome, avatar scelto, dati
                  dell’evento e desideri per consentire lo scambio. I gruppi non
                  sono pubblici. Solo chi ti è assegnato può leggere i tuoi
                  desideri; l’organizzatore vede lo stato di apertura, non gli
                  abbinamenti.
                </p>
                <p>
                  L’autenticazione e il database sono gestiti da Supabase. La
                  demo usa solo dati fittizi e non salva informazioni sul
                  server.
                </p>
                <p>
                  Prima del lancio pubblico occorre indicare titolare, contatto
                  privacy, tempi di conservazione, basi giuridiche e accordi con
                  i fornitori. Nessun tracciamento pubblicitario è implementato.
                </p>
                <p>
                  Questa versione non è ancora aperta al pubblico: gestione
                  cancellazioni e informativa definitiva devono essere
                  completate prima della pubblicazione.
                </p>
              </>
            )}
          </section>
        </div>
      )}
    </>
  );
}
