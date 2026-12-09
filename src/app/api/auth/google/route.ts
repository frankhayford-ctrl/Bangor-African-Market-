import {
  AuthConfigError,
  authErrorRedirect,
  externalOrigin,
  isGoogleAuthEnabled,
  newOAuthState,
  oauthStateCookie,
  cookieSecure,
  redirectTo,
  safeNextPath,
} from "@/lib/auth-http";
import { googleAuthorizeUrl, googleRedirectUri } from "@/lib/google-identity";

export const runtime = "nodejs";

export async function GET(request: Request) {
  if (!isGoogleAuthEnabled()) {
    return new Response(null, { status: 404, headers: { "cache-control": "private, no-store" } });
  }
  const next = safeNextPath(new URL(request.url).searchParams.get("next"));
  try {
    const clientId = process.env.GOOGLE_CLIENT_ID?.trim() ?? "";
    const origin = externalOrigin(request);
    const oauth = newOAuthState(next);
    const location = googleAuthorizeUrl({
      clientId,
      redirectUri: googleRedirectUri(origin),
      state: oauth.state,
      challenge: oauth.challenge,
    });
    return redirectTo(request, location, [
      oauthStateCookie(oauth.sealed, cookieSecure(request)),
    ]);
  } catch (error) {
    if (error instanceof AuthConfigError) {
      return authErrorRedirect(request, "/sign-in", "config", next);
    }
    throw error;
  }
}
