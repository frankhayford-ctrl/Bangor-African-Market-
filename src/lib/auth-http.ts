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
  const site = request.headers.get("sec-fetch-site");
  if (site === "cross-site") return false;
  const origin = request.headers.get("origin");
  // Under `Referrer-Policy: no-referrer` (set by the apps proxy) browsers send
  // `Origin: null`, or no Origin, on same-origin form posts. Sec-Fetch-Site is
  // set by the browser and cannot be forged by a page, so "same-origin" there
  // still proves the post came from this site. "same-site" is not enough:
  // sibling *.apps.grok.bot apps are same-site.
  if (!origin || origin === "null") return site === "same-origin";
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

function isPrivateIpv4(host: string): boolean {
  const parts = host.split(".").map((part) => Number(part));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return false;
  }
  const [a, b] = parts;
  return (
    a === 10 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254) ||
    a === 0
  );
}

/**
 * True when the request's host is one a browser could not show in its address
 * bar (a proxy rewrote Host to a container or cluster name). Loopback counts
 * as internal only in production, so local dev keeps absolute URLs.
 */
export function isInternalHost(hostWithPort: string): boolean {
  let hostname: string;
  try {
    hostname = new URL(`http://${hostWithPort}`).hostname.toLowerCase();
  } catch {
    return true;
  }
  if (hostname === "localhost" || hostname === "[::1]" || hostname.startsWith("127.")) {
    return process.env.NODE_ENV === "production";
  }
  if (hostname.startsWith("[")) return /^\[(fc|fd|fe80:)/.test(hostname);
  if (isPrivateIpv4(hostname)) return true;
  if (!hostname.includes(".")) return true;
  return /\.(internal|local|localdomain|lan|svc|cluster\.local|home\.arpa)$/.test(hostname);
}

/**
 * Location header value. Same-app paths become relative (path + query) when
 * the request host looks internal, so the browser resolves them against the
 * origin it actually shows. Absolute URLs to other origins (Google) are kept.
 */
export function redirectLocation(request: Request, path: string): string {
  const origin = new URL(externalOrigin(request)).origin;
  const url = new URL(path, origin);
  if (url.origin !== origin) return url.toString();
  if (!isInternalHost(externalHost(request))) return url.toString();
  const relative = `${url.pathname}${url.search}${url.hash}`;
  // Never emit a scheme-relative ("//host") or backslash path.
  if (!relative.startsWith("/") || relative.startsWith("//") || relative.startsWith("/\\")) {
    return "/";
  }
  return relative;
}

export function redirectTo(
  request: Request,
  path: string,
  cookies: string[] = [],
): Response {
  const headers = new Headers();
  headers.set("location", redirectLocation(request, path));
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
  // Give anonymous forms a browser-bound CSRF nonce, so the re-rendered page
  // can carry a token even where the browser hides the Origin header.
  const cookies = page === "/account" ? [] : ensureCsrfNonceCookie(request);
  return redirectTo(request, `${page}?${params.toString()}`, cookies);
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

/*
 * CSRF tokens.
 *
 * Stateless HMAC-SHA256 tokens, `<issuedAtSeconds>.<mac>`, where the MAC covers
 * a purpose and a binding. Authenticated forms bind to the profile id. Anonymous
 * forms bind to a random nonce kept in an HttpOnly cookie, so a token an
 * attacker fetches cannot be replayed from the victim's browser (login CSRF).
 *
 * A valid token is accepted on its own; otherwise sameOrigin() decides.
 */

export const CSRF_FIELD = "_csrf";
export const CSRF_TTL_SECONDS = 2 * 60 * 60;
const CSRF_CLOCK_SKEW_SECONDS = 60;
export const CSRF_NONCE_COOKIE = "bam_csrf";
// __Host- cookies cannot carry a Domain attribute, so a sibling
// *.apps.grok.bot app cannot plant a nonce it knows (cookie tossing).
export const CSRF_NONCE_COOKIE_SECURE = "__Host-bam_csrf";
const CSRF_NONCE_MAX_AGE = 60 * 60 * 24 * 7;

export type CsrfPurpose = "password" | "sign-out" | "sign-in" | "sign-up";

function csrfMac(purpose: CsrfPurpose, binding: string, issuedAt: number): string {
  return createHmac("sha256", authSecret())
    .update(JSON.stringify(["bam-csrf-v1", purpose, binding, issuedAt]))
    .digest("base64url");
}

export function createCsrfToken(
  purpose: CsrfPurpose,
  binding: string,
  now: number = Date.now(),
): string {
  if (!binding) throw new Error("A CSRF token needs a binding");
  const issuedAt = Math.floor(now / 1000);
  return `${issuedAt}.${csrfMac(purpose, binding, issuedAt)}`;
}

export function verifyCsrfToken(
  token: string | null | undefined,
  purpose: CsrfPurpose,
  binding: string | null | undefined,
  now: number = Date.now(),
): boolean {
  if (!token || !binding || token.length > 128) return false;
  const match = /^(\d{1,12})\.([A-Za-z0-9_-]{43})$/.exec(token);
  if (!match) return false;
  const issuedAt = Number(match[1]);
  const nowSeconds = Math.floor(now / 1000);
  if (issuedAt > nowSeconds + CSRF_CLOCK_SKEW_SECONDS) return false;
  if (nowSeconds - issuedAt > CSRF_TTL_SECONDS) return false;
  let expected: string;
  try {
    expected = csrfMac(purpose, binding, issuedAt);
  } catch (error) {
    if (error instanceof AuthConfigError) return false;
    throw error;
  }
  const left = Buffer.from(match[2]);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

/** Token for a rendered form. Empty when there is no binding or no AUTH_SECRET. */
export function csrfTokenForForm(
  purpose: CsrfPurpose,
  binding: string | null | undefined,
): string {
  if (!binding) return "";
  try {
    return createCsrfToken(purpose, binding);
  } catch (error) {
    if (error instanceof AuthConfigError) return "";
    throw error;
  }
}

function validNonce(value: string | null): string | null {
  return value && /^[A-Za-z0-9_-]{32,64}$/.test(value) ? value : null;
}

/**
 * Nonce from a request. Over https only the __Host- cookie counts; the plain
 * name is accepted only over http (local dev).
 */
export function csrfNonceFromRequest(request: Request): string | null {
  const header = request.headers.get("cookie");
  const hostCookie = validNonce(readCookie(header, CSRF_NONCE_COOKIE_SECURE));
  if (cookieSecure(request)) return hostCookie;
  return hostCookie ?? validNonce(readCookie(header, CSRF_NONCE_COOKIE));
}

/** Nonce for page rendering, where only the cookie header is at hand. */
export function csrfNonceFromCookieHeader(header: string | null): string | null {
  return (
    validNonce(readCookie(header, CSRF_NONCE_COOKIE_SECURE)) ??
    validNonce(readCookie(header, CSRF_NONCE_COOKIE))
  );
}

export function csrfNonceCookie(nonce: string, secure: boolean): string {
  return serializeCookie(secure ? CSRF_NONCE_COOKIE_SECURE : CSRF_NONCE_COOKIE, nonce, {
    maxAge: CSRF_NONCE_MAX_AGE,
    secure,
  });
}

/** Set-Cookie values that give the browser a nonce if it has none yet. */
export function ensureCsrfNonceCookie(request: Request): string[] {
  if (csrfNonceFromRequest(request)) return [];
  return [csrfNonceCookie(randomBytes(32).toString("base64url"), cookieSecure(request))];
}

/**
 * The CSRF gate for auth form posts: a valid bound token, or a request that
 * sameOrigin() accepts. Without a valid token, a cross-site Sec-Fetch-Site or
 * a mismatched real Origin is rejected.
 */
export function verifyCsrfRequest(
  request: Request,
  input: {
    purpose: CsrfPurpose;
    binding: string | null | undefined;
    token: string | null | undefined;
    now?: number;
  },
): boolean {
  if (verifyCsrfToken(input.token, input.purpose, input.binding, input.now)) return true;
  return sameOrigin(request);
}

export function csrfFormValue(form: FormData | null): string | null {
  const value = form?.get(CSRF_FIELD);
  return typeof value === "string" ? value : null;
}
