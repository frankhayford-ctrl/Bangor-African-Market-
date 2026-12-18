import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "bam_session";
export const OAUTH_COOKIE = "bam_oauth";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 30;
export const OAUTH_MAX_AGE = 60 * 10;

const DEV_AUTH_SECRET = "dev-only-secret-not-for-production-use!!";

export class AuthConfigError extends Error {
  constructor() {
    super("AUTH_SECRET is not configured");
    this.name = "AuthConfigError";
  }
}

export function authSecret(): string {
  const secret = process.env.AUTH_SECRET?.trim() ?? "";
  if (process.env.NODE_ENV === "production") {
    if (secret.length < 32 || secret === DEV_AUTH_SECRET) {
      throw new AuthConfigError();
    }
    return secret;
  }
  if (secret.length >= 32) return secret;
  return DEV_AUTH_SECRET;
}

export type AuthErrorCode =
  | "invalid"
  | "rate"
  | "exists"
  | "email"
  | "password"
  | "match"
  | "origin"
  | "google"
  | "unverified"
  | "link"
  | "config"
  | "current"
  | "reserved";

export const AUTH_ERROR_MESSAGES: Record<AuthErrorCode, string> = {
  invalid: "Email or password is incorrect.",
  rate: "Too many attempts. Wait a few minutes and try again.",
  exists:
    "An account with that email already exists. Sign in, or ask an admin to set a temporary password.",
  email: "Enter a valid email address.",
  password: "Use 10 to 128 characters, with at least one letter and one number.",
  match: "Those passwords do not match.",
  origin: "That request could not be verified. Refresh the page and try again.",
  google: "Google sign-in did not finish. Try again.",
  unverified: "Google has not verified that email, so it cannot be used to sign in.",
  link: "This Google account could not be linked to an existing user.",
  config: "Sign-in is not configured yet. The site owner needs to set AUTH_SECRET.",
  current: "The current password is incorrect.",
  reserved:
    "That email is reserved for an operator. Sign in through the private app gate or Google first, then set a password on Account.",
};

export function authErrorMessage(code: string | undefined | null): string | null {
  if (!code) return null;
  if (code in AUTH_ERROR_MESSAGES) {
    return AUTH_ERROR_MESSAGES[code as AuthErrorCode];
  }
  return null;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(raw: string): string | null {
  const email = raw.trim().toLowerCase();
  if (email.length === 0 || email.length > 254) return null;
  if (!EMAIL_RE.test(email)) return null;
  return email;
}

type GoogleEnv = {
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
};

export function isGoogleAuthEnabled(env?: GoogleEnv): boolean {
  const id = env ? env.GOOGLE_CLIENT_ID : process.env.GOOGLE_CLIENT_ID;
  const secret = env ? env.GOOGLE_CLIENT_SECRET : process.env.GOOGLE_CLIENT_SECRET;
  return Boolean(id?.trim() && secret?.trim());
}

export function signInProviders(env?: GoogleEnv): {
  google: boolean;
} {
  return { google: isGoogleAuthEnabled(env) };
}

export function safeNextPath(raw: string | null | undefined, fallback = "/"): string {
  if (!raw) return fallback;
  const value = raw.trim();
  if (value.length === 0 || value.length > 512) return fallback;
  if (!value.startsWith("/")) return fallback;
  if (value.startsWith("//") || value.startsWith("/\\")) return fallback;
  if (value.includes("\\") || value.includes("://")) return fallback;
  if (value.includes("\n") || value.includes("\r")) return fallback;
  return value;
}

export function signInRedirect(nextPath: string): string {
  return `/sign-in?next=${encodeURIComponent(safeNextPath(nextPath))}`;
}

export function redirectTargetForShopper(
  profile: { id: string } | null,
  nextPath: string,
): string | null {
  if (profile) return null;
  return signInRedirect(nextPath);
}

export function externalHost(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwarded || request.headers.get("host") || new URL(request.url).host;
  if (!/^[\w.\-:[\]]+$/.test(host)) return new URL(request.url).host;
  return host;
}

// The apps proxy can present these hosts as http, while the browser origin is https.
function isGrokAppsHost(host: string): boolean {
  return host.toLowerCase().endsWith(".apps.grok.bot");
}

export function externalOrigin(request: Request): string {
  const host = externalHost(request);
  if (isGrokAppsHost(host)) return `https://${host}`;
  const forwarded = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const proto =
    forwarded === "https" || forwarded === "http"
      ? forwarded
      : new URL(request.url).protocol.replace(":", "");
  return `${proto}://${host}`;
}

export function cookieSecure(request: Request): boolean {
  if (isGrokAppsHost(externalHost(request))) return true;
  const forwarded = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  if (forwarded === "https") return true;
  if (forwarded === "http") return false;
  if (new URL(request.url).protocol === "https:") return true;
  return false;
}

export function sameOrigin(request: Request): boolean {
  if (request.headers.get("sec-fetch-site") === "cross-site") return false;
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    // URL.origin lowercases the host, so this stays case-insensitive.
    return new URL(origin).origin === new URL(externalOrigin(request)).origin;
  } catch {
    return false;
  }
}

export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "";
  const real = request.headers.get("x-real-ip")?.trim() ?? "";
  const cleaned = (forwarded || real).replace(/[^a-fA-F0-9:.]/g, "").slice(0, 64);
  return cleaned || "unknown";
}

export function readCookie(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const trimmed = part.trim();
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    if (trimmed.slice(0, eq) !== name) continue;
    const raw = trimmed.slice(eq + 1);
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  }
  return null;
}

export function serializeCookie(
  name: string,
  value: string,
  options: { maxAge: number; secure: boolean },
): string {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${options.maxAge}`,
  ];
  if (options.secure) parts.push("Secure");
  return parts.join("; ");
}

export function sessionCookie(token: string, secure: boolean): string {
  return serializeCookie(SESSION_COOKIE, token, {
    maxAge: token ? SESSION_MAX_AGE : 0,
    secure,
  });
}

export function clearSessionCookie(secure: boolean): string {
  return serializeCookie(SESSION_COOKIE, "", { maxAge: 0, secure });
}

export function oauthStateCookie(value: string, secure: boolean): string {
  return serializeCookie(OAUTH_COOKIE, value, {
    maxAge: value ? OAUTH_MAX_AGE : 0,
    secure,
  });
}

export function redirectTo(
  request: Request,
  path: string,
  cookies: string[] = [],
): Response {
  const headers = new Headers();
  headers.set("location", new URL(path, externalOrigin(request)).toString());
  headers.set("cache-control", "private, no-store");
  for (const cookie of cookies) headers.append("set-cookie", cookie);
  return new Response(null, { status: 303, headers });
}

export function authErrorRedirect(
  request: Request,
  page: "/sign-in" | "/sign-up" | "/account",
  code: AuthErrorCode,
  nextPath?: string,
): Response {
  const params = new URLSearchParams({ error: code });
  if (nextPath !== undefined) params.set("next", safeNextPath(nextPath));
  return redirectTo(request, `${page}?${params.toString()}`);
}

export function redirectWithSession(
  request: Request,
  path: string,
  token: string,
): Response {
  return redirectTo(request, safeNextPath(path), [
    sessionCookie(token, cookieSecure(request)),
  ]);
}

type SealedState = {
  state: string;
  verifier: string;
  next: string;
  exp: number;
};

export function createPkcePair(): { verifier: string; challenge: string } {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

export function sealOAuthState(value: SealedState): string {
  const payload = Buffer.from(JSON.stringify(value)).toString("base64url");
  const sig = createHmac("sha256", authSecret()).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function openOAuthState(sealed: string): SealedState | null {
  const dot = sealed.lastIndexOf(".");
  if (dot <= 0) return null;
  const payload = sealed.slice(0, dot);
  const sig = sealed.slice(dot + 1);
  const expected = createHmac("sha256", authSecret()).update(payload).digest("base64url");
  const left = Buffer.from(sig);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !timingSafeEqual(left, right)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString()) as SealedState;
    if (!parsed || typeof parsed.state !== "string" || typeof parsed.verifier !== "string") {
      return null;
    }
    if (typeof parsed.exp !== "number" || parsed.exp < Date.now()) return null;
    return {
      state: parsed.state,
      verifier: parsed.verifier,
      next: safeNextPath(parsed.next),
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export function newOAuthState(nextPath: string): {
  state: string;
  verifier: string;
  challenge: string;
  sealed: string;
} {
  const { verifier, challenge } = createPkcePair();
  const state = randomBytes(16).toString("base64url");
  const sealed = sealOAuthState({
    state,
    verifier,
    next: safeNextPath(nextPath),
    exp: Date.now() + OAUTH_MAX_AGE * 1000,
  });
  return { state, verifier, challenge, sealed };
}
