import { headers } from "next/headers";
import { getIdentity, requireIdentity } from "../../cursor/identity";
import { sql } from "./db";
import type { Profile, Role } from "./types";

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

export async function ensureProfile(input: {
  sub: string;
  email: string;
  name: string;
}): Promise<Profile> {
  const existing = await sql<Profile>("select * from profiles where id = $1", [
    input.sub,
  ]);
  if (existing[0]) {
    await sql(
      "update profiles set email = $2, name = coalesce(nullif($3, ''), name) where id = $1",
      [input.sub, input.email, input.name],
    );
    const refreshed = await sql<Profile>(
      "select * from profiles where id = $1",
      [input.sub],
    );
    return refreshed[0];
  }

  const admins = await sql<{ count: string }>(
    "select count(*)::text as count from profiles where role = 'admin'",
  );
  const role: Role = Number(admins[0]?.count ?? 0) === 0 ? "admin" : "shopper";

  await sql(
    `insert into profiles (id, email, name, role)
     values ($1, $2, $3, $4)
     on conflict (id) do update
       set email = excluded.email,
           name = coalesce(nullif(excluded.name, ''), profiles.name)`,
    [input.sub, input.email, input.name || "Guest", role],
  );

  if (role === "admin") {
    await sql(
      `insert into drivers (profile_id, active, vehicle_info, notes)
       values ($1, false, '', 'Platform admin — not an active driver')
       on conflict (profile_id) do nothing`,
      [input.sub],
    );
  }

  const created = await sql<Profile>("select * from profiles where id = $1", [
    input.sub,
  ]);
  return created[0];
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
