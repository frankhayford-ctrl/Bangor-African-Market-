import {
  getIdentity,
  requireIdentity,
  type Identity,
} from "../../cursor/identity";
import { resolveViewer, type AuthSource, type ViewerClaim } from "./app-auth";
import { ensureProfile } from "./profiles";
import type { Profile, Role } from "./types";

export { ensureProfile };
export type { AuthSource };

function claimFromIdentity(identity: Identity): ViewerClaim {
  if (!identity.verified) return { verified: false };
  if (identity.kind === "key") return { verified: true, kind: "key" };
  return {
    verified: true,
    kind: "person",
    sub: identity.sub,
    email: identity.email,
    name: identity.name,
    simulated: identity.simulated,
  };
}

async function requestHeaders() {
  const { headers } = await import("next/headers");
  return headers();
}

export async function getViewerIdentity() {
  const h = await requestHeaders();
  return getIdentity(h);
}

export async function requireViewer(request?: Request) {
  if (request) return requireIdentity(request);
  const h = await requestHeaders();
  return requireIdentity(h);
}

export async function getCurrentProfile(): Promise<{
  identity: Awaited<ReturnType<typeof getViewerIdentity>>;
  profile: Profile | null;
  authSource: AuthSource | null;
}> {
  const h = await requestHeaders();
  const identity = await getIdentity(h);
  const resolved = await resolveViewer({
    claim: claimFromIdentity(identity),
    cookieHeader: h.get("cookie"),
  });
  return { identity, profile: resolved.profile, authSource: resolved.authSource };
}

export async function requireRequestProfile(request: Request): Promise<
  | {
      profile: Profile;
      authSource: AuthSource;
      identity: { sub: string; email: string; name: string; simulated?: boolean };
    }
  | Response
> {
  const identity = await getIdentity(request);
  if (identity.verified && identity.kind === "key") {
    return Response.json(
      { error: "API keys cannot use this app UI" },
      { status: 403, headers: { "cache-control": "private, no-store" } },
    );
  }
  const resolved = await resolveViewer({
    claim: claimFromIdentity(identity),
    cookieHeader: request.headers.get("cookie"),
  });
  if (!resolved.profile || !resolved.authSource) {
    const reason = identity.verified ? "no_profile" : identity.reason;
    return Response.json(
      { error: "unauthorized", reason },
      { status: 401, headers: { "cache-control": "private, no-store" } },
    );
  }
  return {
    profile: resolved.profile,
    authSource: resolved.authSource,
    identity: {
      sub: resolved.profile.id,
      email: resolved.profile.email,
      name: resolved.profile.name,
      simulated: identity.verified ? identity.simulated : false,
    },
  };
}

export function canAccessStore(role: Role): boolean {
  return role === "store_owner" || role === "admin";
}

export function canAccessDriver(role: Role): boolean {
  return role === "driver" || role === "admin";
}

export function canAccessAdmin(role: Role): boolean {
  return role === "admin";
}
