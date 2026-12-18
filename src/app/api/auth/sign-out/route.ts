import { destroySession, profileForSessionToken } from "@/lib/app-auth";
import {
  SESSION_COOKIE,
  clearSessionCookie,
  cookieSecure,
  csrfFormValue,
  ensureCsrfNonceCookie,
  readCookie,
  redirectTo,
  sameOrigin,
  verifyCsrfRequest,
} from "@/lib/auth-http";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const token = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  // Only look up the session when headers alone do not pass.
  if (!sameOrigin(request)) {
    const form = await request.formData().catch(() => null);
    const profile = token ? await profileForSessionToken(token) : null;
    const verified = verifyCsrfRequest(request, {
      purpose: "sign-out",
      binding: profile?.id ?? null,
      token: csrfFormValue(form),
    });
    if (!verified) {
      return new Response(null, { status: 403, headers: { "cache-control": "private, no-store" } });
    }
  }
  await destroySession(token);
  return redirectTo(request, "/", [
    clearSessionCookie(cookieSecure(request)),
    ...ensureCsrfNonceCookie(request),
  ]);
}
