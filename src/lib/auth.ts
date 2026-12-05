import { headers } from "next/headers";
import { getIdentity, requireIdentity } from "../../cursor/identity";
import { ensureProfile } from "./profiles";
import type { Profile, Role } from "./types";

export { ensureProfile };

export async function getViewerIdentity() {
  const h = await headers();
  return getIdentity(h);
}

export async function requireViewer(request?: Request) {
  if (request) {
    return requireIdentity(request);
  }
  const h = await headers();
  return requireIdentity(h);
}

export async function getCurrentProfile(): Promise<{
  identity: Awaited<ReturnType<typeof getViewerIdentity>>;
  profile: Profile | null;
}> {
  const identity = await getViewerIdentity();
  if (!identity.verified) {
    return { identity, profile: null };
  }
  if (identity.kind === "key") {
    return { identity, profile: null };
  }
  const profile = await ensureProfile({
    sub: identity.sub,
    email: identity.email,
    name: identity.name,
  });
  return { identity, profile };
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
