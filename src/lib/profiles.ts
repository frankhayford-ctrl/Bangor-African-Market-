import { sql } from "./db";
import type { Profile, Role } from "./types";

/**
 * Emails in ADMIN_EMAILS (comma-separated) are promoted to admin on sign-in.
 * Blank entries are ignored. Comparison is case-insensitive.
 */
export function parseAdminEmails(raw: string | undefined): string[] {
  const seen = new Set<string>();
  for (const part of (raw ?? "").split(",")) {
    const email = part.trim().toLowerCase();
    if (email) seen.add(email);
  }
  return [...seen];
}

export function emailIsListedAdmin(
  email: string,
  listed = parseAdminEmails(process.env.ADMIN_EMAILS),
): boolean {
  const normalized = email.trim().toLowerCase();
  return normalized !== "" && listed.includes(normalized);
}

/**
 * Create or refresh the signed-in person's profile.
 * ADMIN_EMAILS promotion applies only when the caller proved they control the
 * email (platform gate or verified Google). Password sessions never promote.
 * An admin who is not listed stays an admin.
 */
export async function ensureProfile(input: {
  sub: string;
  email: string;
  name: string;
  /** True when the identity provider verified control of this email. */
  emailVerified?: boolean;
}): Promise<Profile> {
  const promote =
    input.emailVerified === true && emailIsListedAdmin(input.email);
  const existing = await sql<Profile>("select * from profiles where id = $1", [
    input.sub,
  ]);
  if (existing[0]) {
    await sql(
      `update profiles
       set email = $2,
           name = coalesce(nullif($3, ''), name),
           role = case when $4 then 'admin' else role end
       where id = $1`,
      [input.sub, input.email, input.name, promote],
    );
    const refreshed = await sql<Profile>(
      "select * from profiles where id = $1",
      [input.sub],
    );
    return refreshed[0];
  }

  const role: Role = promote ? "admin" : "shopper";
  await sql(
    `insert into profiles (id, email, name, role)
     values ($1, $2, $3, $4)
     on conflict (id) do update
       set email = excluded.email,
           name = coalesce(nullif(excluded.name, ''), profiles.name),
           role = case
             when excluded.role = 'admin' then 'admin'
             else profiles.role
           end`,
    [input.sub, input.email, input.name || "Guest", role],
  );

  const created = await sql<Profile>("select * from profiles where id = $1", [
    input.sub,
  ]);
  return created[0];
}
