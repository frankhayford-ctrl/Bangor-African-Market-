import { authAttemptBlocked, authPolicy, recordAuthAttempt, signInWithGoogle } from "@/lib/app-auth";
import {
  AuthConfigError,
  OAUTH_COOKIE,
  clientIp,
  cookieSecure,
  externalOrigin,
  isGoogleAuthEnabled,
  oauthStateCookie,
  openOAuthState,
  readCookie,
  redirectTo,
  sessionCookie,
} from "@/lib/auth-http";
import { exchangeGoogleCode, googleRedirectUri } from "@/lib/google-identity";

export const runtime = "nodejs";

export async function GET(request: Request) {
  if (!isGoogleAuthEnabled()) {
    return new Response(null, { status: 404, headers: { "cache-control": "private, no-store" } });
  }
  const secure = cookieSecure(request);
  const clear = oauthStateCookie("", secure);
  const fail = (code: "google" | "rate" | "unverified" | "link" | "config") =>
    redirectTo(request, `/sign-in?error=${code}`, [clear]);

  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const sealed = readCookie(request.headers.get("cookie"), OAUTH_COOKIE);
  if (!code || !state || !sealed) return fail("google");

  let payload: ReturnType<typeof openOAuthState>;
  try {
    payload = openOAuthState(sealed);
  } catch (error) {
    if (error instanceof AuthConfigError) return fail("config");
    throw error;
  }
  if (!payload || payload.state !== state) return fail("google");

  const ipKey = `ip:${clientIp(request)}`;
  if (
    await authAttemptBlocked(
      ipKey,
      "google",
      authPolicy.googleIpAttempts,
      authPolicy.googleWindowMinutes,
    )
  ) {
    return fail("rate");
  }
  await recordAuthAttempt(ipKey, "google");

  const clientId = process.env.GOOGLE_CLIENT_ID?.trim() ?? "";
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim() ?? "";
  const identity = await exchangeGoogleCode({
    code,
    verifier: payload.verifier,
    redirectUri: googleRedirectUri(externalOrigin(request)),
    clientId,
    clientSecret,
  });
  if (!identity) return fail("google");

  try {
    const result = await signInWithGoogle(identity);
    if (!result.ok) {
      const codeName =
        result.code === "unverified" || result.code === "link" ? result.code : "google";
      return fail(codeName);
    }
    return redirectTo(request, payload.next, [
      sessionCookie(result.token, secure),
      clear,
    ]);
  } catch (error) {
    if (error instanceof AuthConfigError) return fail("config");
    throw error;
  }
}
