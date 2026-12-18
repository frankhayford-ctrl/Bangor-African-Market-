import { createHash, randomBytes } from "node:crypto";
import {
  SESSION_COOKIE,
  authSecret,
  normalizeEmail,
  readCookie,
  type AuthErrorCode,
} from "./auth-http";
import { withTransaction, sql, type QueryFn } from "./db";
import { hashPassword, passwordRuleError, verifyPassword } from "./passwords";
import { emailIsListedAdmin, ensureProfile } from "./profiles";
import type { Profile, Role } from "./types";

/**
 * App-owned sessions.
 *
 * Auth.js is a poor fit here: profiles are already keyed by the platform
 * subject, local PGlite and production Postgres share one SQL helper, and a
 * verified platform JWT has to keep working until the app is public. This
 * layer stores passwords and sessions in that same database.
 */

export type AuthSource = "platform" | "app";

export type ViewerClaim =
  | {
      verified: true;
      kind: "person";
      sub: string;
      email: string;
      name: string;
      simulated: boolean;
    }
  | { verified: true; kind: "key" }
  | { verified: false };

export type AuthSuccess = { ok: true; profile: Profile; token: string };
export type AuthFailure = { ok: false; code: AuthErrorCode };
export type AuthResult = AuthSuccess | AuthFailure;

export const authPolicy = {
  signInEmailFailures: 8,
  signInIpFailures: 30,
  signInWindowMinutes: 15,
  signUpEmailAttempts: 5,
  signUpIpAttempts: 5,
  signUpWindowMinutes: 60,
  googleIpAttempts: 20,
  googleWindowMinutes: 15,
};

const ROLES: Role[] = ["shopper", "store_owner", "driver", "admin"];

function failure(code: AuthErrorCode): AuthFailure {
  return { ok: false, code };
}

function isUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = "code" in error ? String((error as { code?: unknown }).code) : "";
  if (code === "23505") return true;
  const message = error instanceof Error ? error.message : "";
  return /unique|duplicate/i.test(message);
}

function displayName(name: string | undefined, email: string): string {
  const cleaned = (name ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 80);
  if (cleaned) return cleaned;
  const local = email.split("@")[0]?.replace(/[^\w.\- ]+/g, "").trim() ?? "";
  return (local || "Shopper").slice(0, 80);
}

function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

async function attemptCount(
  key: string,
  kind: string,
  windowMinutes: number,
): Promise<number> {
  const rows = await sql<{ count: string }>(
    `select count(*)::text as count
     from auth_attempts
     where bucket_key = $1
       and kind = $2
       and created_at > now() - ($3::int * interval '1 minute')`,
    [key, kind, windowMinutes],
  );
  return Number(rows[0]?.count ?? 0);
}

export async function authAttemptBlocked(
  key: string,
  kind: string,
  max: number,
  windowMinutes: number,
): Promise<boolean> {
  await sql(
    "delete from auth_attempts where created_at < now() - interval '2 days'",
  );
  return (await attemptCount(key, kind, windowMinutes)) >= max;
}

export async function recordAuthAttempt(key: string, kind: string): Promise<void> {
  await sql("insert into auth_attempts (bucket_key, kind) values ($1, $2)", [
    key,
    kind,
  ]);
}

let dummyHash: Promise<string> | null = null;

async function burnPasswordTime(password: string): Promise<void> {
  dummyHash ??= hashPassword("dummy-password-not-a-real-account");
  await verifyPassword(await dummyHash, password);
}

export async function createSession(profileId: string): Promise<string> {
  authSecret();
  const token = randomBytes(32).toString("base64url");
  await sql(
    `insert into app_sessions (token_hash, profile_id, expires_at)
     values ($1, $2, now() + interval '30 days')`,
    [hashSessionToken(token), profileId],
  );
  return token;
}

export async function destroySession(token: string | null): Promise<void> {
  if (!token) return;
  await sql("delete from app_sessions where token_hash = $1", [
    hashSessionToken(token),
  ]);
}

export async function profileForSessionToken(
  token: string | null,
): Promise<Profile | null> {
  if (!token) return null;
  const tokenHash = hashSessionToken(token);
  const rows = await sql<Profile>(
    `select p.*
     from app_sessions s
     join profiles p on p.id = s.profile_id
     where s.token_hash = $1 and s.expires_at > now()`,
    [tokenHash],
  );
  if (!rows[0]) {
    await sql("delete from app_sessions where token_hash = $1", [tokenHash]);
    return null;
  }
  return ensureProfile({
    sub: rows[0].id,
    email: rows[0].email,
    name: rows[0].name,
    emailVerified: false,
  });
}

export async function resolveViewer(input: {
  claim: ViewerClaim;
  cookieHeader: string | null;
}): Promise<{ profile: Profile | null; authSource: AuthSource | null }> {
  if (input.claim.verified && input.claim.kind === "key") {
    return { profile: null, authSource: null };
  }

  if (input.claim.verified && input.claim.kind === "person" && !input.claim.simulated) {
    const profile = await ensureProfile({
      sub: input.claim.sub,
      email: input.claim.email,
      name: input.claim.name,
      emailVerified: true,
    });
    return { profile, authSource: "platform" };
  }

  const token = readCookie(input.cookieHeader, SESSION_COOKIE);
  const appProfile = token ? await profileForSessionToken(token) : null;
  if (appProfile) return { profile: appProfile, authSource: "app" };

  if (input.claim.verified && input.claim.kind === "person") {
    const profile = await ensureProfile({
      sub: input.claim.sub,
      email: input.claim.email,
      name: input.claim.name,
      emailVerified: true,
    });
    return { profile, authSource: "platform" };
  }

  return { profile: null, authSource: null };
}

export async function hasPassword(profileId: string): Promise<boolean> {
  const rows = await sql(
    "select profile_id from app_credentials where profile_id = $1",
    [profileId],
  );
  return rows.length > 0;
}

export async function signUp(input: {
  email: string;
  password: string;
  confirmPassword: string;
  name?: string;
  ip: string;
}): Promise<AuthResult> {
  authSecret();
  const email = normalizeEmail(input.email);
  if (!email) return failure("email");
  if (passwordRuleError(input.password)) return failure("password");
  if (input.password !== input.confirmPassword) return failure("match");

  const emailKey = `email:${email}`;
  const ipKey = `ip:${input.ip || "unknown"}`;
  if (
    (await authAttemptBlocked(
      emailKey,
      "signup",
      authPolicy.signUpEmailAttempts,
      authPolicy.signUpWindowMinutes,
    )) ||
    (await authAttemptBlocked(
      ipKey,
      "signup",
      authPolicy.signUpIpAttempts,
      authPolicy.signUpWindowMinutes,
    ))
  ) {
    return failure("rate");
  }
  await recordAuthAttempt(emailKey, "signup");
  await recordAuthAttempt(ipKey, "signup");

  const existing = await sql<{ id: string }>(
    "select id from profiles where lower(email) = $1",
    [email],
  );
  if (existing.length > 0) return failure("exists");
  // Operator addresses are claimed only after a verified identity (platform or
  // Google). Password sign-up must not mint or lock those emails.
  if (emailIsListedAdmin(email)) return failure("reserved");

  const id = `app:${crypto.randomUUID()}`;
  const passwordHash = await hashPassword(input.password);
  const name = displayName(input.name, email);
  const role: Role = "shopper";
  try {
    await withTransaction(async (run: QueryFn) => {
      await run(
        `insert into profiles (id, email, name, role)
         values ($1, $2, $3, $4)`,
        [id, email, name, role],
      );
      await run(
        `insert into app_credentials (profile_id, password_hash)
         values ($1, $2)`,
        [id, passwordHash],
      );
    });
  } catch (error) {
    if (isUniqueViolation(error)) return failure("exists");
    throw error;
  }

  const profile = await ensureProfile({
    sub: id,
    email,
    name,
    emailVerified: false,
  });
  const token = await createSession(profile.id);
  return { ok: true, profile, token };
}

export async function signInWithPassword(input: {
  email: string;
  password: string;
  ip: string;
}): Promise<AuthResult> {
  authSecret();
  const email = normalizeEmail(input.email);
  if (!email || input.password.length === 0 || input.password.length > 128) {
    if (input.password.length > 0 && input.password.length <= 128) {
      await burnPasswordTime(input.password);
    }
    return failure("invalid");
  }

  const emailKey = `email:${email}`;
  const ipKey = `ip:${input.ip || "unknown"}`;
  if (
    (await authAttemptBlocked(
      emailKey,
      "signin",
      authPolicy.signInEmailFailures,
      authPolicy.signInWindowMinutes,
    )) ||
    (await authAttemptBlocked(
      ipKey,
      "signin",
      authPolicy.signInIpFailures,
      authPolicy.signInWindowMinutes,
    ))
  ) {
    return failure("rate");
  }

  const rows = await sql<{ id: string; password_hash: string }>(
    `select p.id, c.password_hash
     from profiles p
     join app_credentials c on c.profile_id = p.id
     where lower(p.email) = $1`,
    [email],
  );
  const row = rows.length === 1 ? rows[0] : undefined;
  const matches = row
    ? await verifyPassword(row.password_hash, input.password)
    : false;
  if (!row) await burnPasswordTime(input.password);
  if (!row || !matches) {
    await recordAuthAttempt(emailKey, "signin");
    await recordAuthAttempt(ipKey, "signin");
    return failure("invalid");
  }

  await sql("delete from auth_attempts where kind = 'signin' and bucket_key = $1", [
    emailKey,
  ]);
  const profile = await ensureProfile({
    sub: row.id,
    email,
    name: "",
    emailVerified: false,
  });
  const token = await createSession(profile.id);
  return { ok: true, profile, token };
}

async function refreshLinkedProfile(
  profileId: string,
  email: string,
  name: string,
): Promise<Profile> {
  const current = await sql<Profile>("select * from profiles where id = $1", [
    profileId,
  ]);
  let emailForProfile = email;
  const currentEmail = current[0]?.email?.trim().toLowerCase() ?? "";
  if (currentEmail && currentEmail !== email) {
    const others = await sql<{ id: string }>(
      "select id from profiles where lower(email) = $1 and id <> $2",
      [email, profileId],
    );
    if (others.length > 0) emailForProfile = current[0].email;
  }
  try {
    return await ensureProfile({
      sub: profileId,
      email: emailForProfile,
      name,
      emailVerified: true,
    });
  } catch (error) {
    if (!isUniqueViolation(error) || !current[0]) throw error;
    return ensureProfile({
      sub: profileId,
      email: current[0].email,
      name,
      emailVerified: true,
    });
  }
}

export async function signInWithGoogle(input: {
  providerAccountId: string;
  email: string;
  emailVerified: boolean;
  name: string;
}): Promise<AuthResult> {
  authSecret();
  if (!input.emailVerified) return failure("unverified");
  const email = normalizeEmail(input.email);
  if (!email || !input.providerAccountId) return failure("unverified");
  const name = displayName(input.name, email);

  const linked = await sql<{ profile_id: string }>(
    `select profile_id from oauth_accounts
     where provider = 'google' and provider_account_id = $1`,
    [input.providerAccountId],
  );
  if (linked[0]) {
    const profile = await refreshLinkedProfile(linked[0].profile_id, email, name);
    await sql(
      `update oauth_accounts set email = $2
       where provider = 'google' and provider_account_id = $1`,
      [input.providerAccountId, email],
    );
    const token = await createSession(profile.id);
    return { ok: true, profile, token };
  }

  const matches = await sql<Profile>(
    "select * from profiles where lower(email) = $1",
    [email],
  );
  if (matches.length > 1) return failure("link");
  if (matches.length === 1) {
    const other = await sql<{ provider_account_id: string }>(
      `select provider_account_id from oauth_accounts
       where provider = 'google' and profile_id = $1`,
      [matches[0].id],
    );
    if (other.length > 0 && other[0].provider_account_id !== input.providerAccountId) {
      return failure("link");
    }
    try {
      await sql(
        `insert into oauth_accounts (provider, provider_account_id, profile_id, email)
         values ('google', $1, $2, $3)`,
        [input.providerAccountId, matches[0].id, email],
      );
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
    }
    const profile = await ensureProfile({
      sub: matches[0].id,
      email,
      name,
      emailVerified: true,
    });
    const token = await createSession(profile.id);
    return { ok: true, profile, token };
  }

  const id = `app:${crypto.randomUUID()}`;
  const profile = await ensureProfile({
    sub: id,
    email,
    name,
    emailVerified: true,
  });
  if (!ROLES.includes(profile.role)) return failure("link");
  try {
    await sql(
      `insert into oauth_accounts (provider, provider_account_id, profile_id, email)
       values ('google', $1, $2, $3)`,
      [input.providerAccountId, profile.id, email],
    );
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const again = await sql<{ profile_id: string }>(
      `select profile_id from oauth_accounts
       where provider = 'google' and provider_account_id = $1`,
      [input.providerAccountId],
    );
    if (!again[0]) throw error;
    const existing = await ensureProfile({
      sub: again[0].profile_id,
      email,
      name,
      emailVerified: true,
    });
    const token = await createSession(existing.id);
    return { ok: true, profile: existing, token };
  }
  const token = await createSession(profile.id);
  return { ok: true, profile, token };
}

export async function setOwnPassword(input: {
  profileId: string;
  currentPassword: string;
  newPassword: string;
}): Promise<{ ok: true; token: string } | AuthFailure> {
  if (passwordRuleError(input.newPassword)) return failure("password");
  const existing = await sql<{ password_hash: string }>(
    "select password_hash from app_credentials where profile_id = $1",
    [input.profileId],
  );
  if (existing[0]) {
    const matches = await verifyPassword(
      existing[0].password_hash,
      input.currentPassword,
    );
    if (!matches) return failure("current");
    await sql(
      `update app_credentials
       set password_hash = $2, updated_at = now()
       where profile_id = $1`,
      [input.profileId, await hashPassword(input.newPassword)],
    );
  } else {
    await sql(
      `insert into app_credentials (profile_id, password_hash)
       values ($1, $2)`,
      [input.profileId, await hashPassword(input.newPassword)],
    );
  }
  await sql("delete from app_sessions where profile_id = $1", [input.profileId]);
  const token = await createSession(input.profileId);
  return { ok: true, token };
}

function temporaryPassword(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const bytes = randomBytes(18);
  let out = "";
  for (const byte of bytes) out += alphabet[byte % alphabet.length];
  if (!/[A-Za-z]/.test(out) || !/[0-9]/.test(out)) return temporaryPassword();
  return out;
}

export async function adminSetTemporaryPassword(emailRaw: string): Promise<
  | { ok: true; temporaryPassword: string; role: Role }
  | { ok: false; code: "email" | "missing" }
> {
  const email = normalizeEmail(emailRaw);
  if (!email) return { ok: false, code: "email" };
  const profiles = await sql<Profile>(
    "select * from profiles where lower(email) = $1",
    [email],
  );
  if (profiles.length !== 1) return { ok: false, code: "missing" };
  const password = temporaryPassword();
  const passwordHash = await hashPassword(password);
  await sql(
    `insert into app_credentials (profile_id, password_hash)
     values ($1, $2)
     on conflict (profile_id) do update
       set password_hash = excluded.password_hash,
           updated_at = now()`,
    [profiles[0].id, passwordHash],
  );
  await sql("delete from app_sessions where profile_id = $1", [profiles[0].id]);
  const after = await sql<Profile>("select * from profiles where id = $1", [
    profiles[0].id,
  ]);
  return {
    ok: true,
    temporaryPassword: password,
    role: after[0]?.role ?? profiles[0].role,
  };
}
