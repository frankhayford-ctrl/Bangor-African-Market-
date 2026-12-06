import { sql } from "./db";
import type { Profile, Role } from "./types";

const ROLES: Role[] = ["shopper", "store_owner", "driver", "admin"];

export type DemoRoleEnv = {
  NODE_ENV?: string;
  ALLOW_DEMO_ROLES?: string;
  DATABASE_URL?: string;
};

/**
 * The header control may change the signed-in person's role only outside
 * production, and only for local sample data or an explicit opt-in.
 * ALLOW_DEMO_ROLES is off unless it is exactly "1", and it does nothing
 * when NODE_ENV is production.
 */
export function demoRoleSwitchAllowed(env: DemoRoleEnv = process.env): boolean {
  if (env.NODE_ENV === "production") return false;
  if ((env.ALLOW_DEMO_ROLES ?? "").trim() === "1") return true;
  return (env.DATABASE_URL ?? "").trim() === "";
}

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && ROLES.includes(value as Role);
}

export async function applyDemoRoleSwitch(
  profile: Profile,
  role: unknown,
  env: DemoRoleEnv = process.env,
): Promise<
  | { ok: true; role: Role }
  | { ok: false; status: 400 | 403; error: string }
> {
  if (!demoRoleSwitchAllowed(env)) {
    return { ok: false, status: 403, error: "Demo role switching is unavailable" };
  }
  if (!isRole(role)) {
    return { ok: false, status: 400, error: "Invalid role" };
  }

  await sql("update profiles set role = $2 where id = $1", [profile.id, role]);

  if (role === "driver") {
    await sql(
      `insert into drivers (profile_id, active, vehicle_info)
       values ($1, true, 'Demo vehicle')
       on conflict (profile_id) do update set active = true`,
      [profile.id],
    );
  }

  return { ok: true, role };
}
