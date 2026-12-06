import { destroySession } from "@/lib/app-auth";
import {
  SESSION_COOKIE,
  clearSessionCookie,
  cookieSecure,
  readCookie,
  redirectTo,
  sameOrigin,
} from "@/lib/auth-http";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!sameOrigin(request)) {
    return new Response(null, { status: 403, headers: { "cache-control": "private, no-store" } });
  }
  const token = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  await destroySession(token);
  return redirectTo(request, "/", [clearSessionCookie(cookieSecure(request))]);
}
