import { requireIdentity } from "../../../cursor/identity";
import {
  canAccessAdmin,
  canAccessDriver,
  canAccessStore,
  ensureProfile,
} from "@/lib/auth";
import type { Profile, Role } from "@/lib/types";

export async function requireProfile(request: Request): Promise<
  | { profile: Profile; identity: { sub: string; email: string; name: string; simulated?: boolean } }
  | Response
> {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  if (identity.kind === "key") {
    return Response.json({ error: "API keys cannot use this app UI" }, { status: 403 });
  }
  const profile = await ensureProfile({
    sub: identity.sub,
    email: identity.email,
    name: identity.name,
  });
  return {
    profile,
    identity: {
      sub: identity.sub,
      email: identity.email,
      name: identity.name,
      simulated: identity.simulated,
    },
  };
}

export async function requireRole(
  request: Request,
  allowed: Role[],
): Promise<{ profile: Profile } | Response> {
  const result = await requireProfile(request);
  if (result instanceof Response) return result;
  if (!allowed.includes(result.profile.role)) {
    return Response.json({ error: "Forbidden for this role" }, { status: 403 });
  }
  return result;
}

export function storeGuard(role: Role) {
  return canAccessStore(role);
}
export function driverGuard(role: Role) {
  return canAccessDriver(role);
}
export function adminGuard(role: Role) {
  return canAccessAdmin(role);
}

export function jsonOk(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { "cache-control": "private, no-store" },
  });
}
