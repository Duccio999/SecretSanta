export type Route =
  | { kind: "home" | "demo" | "groups" | "create" }
  | { kind: "join"; invite: string }
  | { kind: "group"; id: string };

export const invitePattern = /^[A-Z0-9]{1,32}$/;
const groupPattern = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function normalizeInvite(input: string) {
  return input.trim().toUpperCase();
}

export function readRoute(params: URLSearchParams): Route {
  const invite = normalizeInvite(params.get("invito") || "");
  if (invitePattern.test(invite)) return { kind: "join", invite };
  const action = params.get("azione");
  if (action === "organizza") return { kind: "create" };
  if (action === "partecipa") return { kind: "join", invite: "" };
  const group = params.get("gruppo") || "";
  if (groupPattern.test(group)) return { kind: "group", id: group.toLowerCase() };
  if (params.get("vista") === "gruppi") return { kind: "groups" };
  if (params.get("vista") === "demo") return { kind: "demo" };
  return { kind: "home" };
}

export function routePath(route: Route) {
  const params = new URLSearchParams();
  switch (route.kind) {
    case "join":
      if (invitePattern.test(route.invite)) params.set("invito", route.invite);
      else params.set("azione", "partecipa");
      break;
    case "create":
      params.set("azione", "organizza");
      break;
    case "group":
      params.set("gruppo", route.id);
      break;
    case "groups":
      params.set("vista", "gruppi");
      break;
    case "demo":
      params.set("vista", "demo");
      break;
  }
  return params.size ? `/?${params}` : "/";
}
