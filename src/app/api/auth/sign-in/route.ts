import { signInWithPassword } from "@/lib/app-auth";
import {
  AuthConfigError,
  authErrorRedirect,
  clientIp,
  redirectWithSession,
  safeNextPath,
  sameOrigin,
} from "@/lib/auth-http";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const next = safeNextPath(form ? String(form.get("next") ?? "") : "/");
  if (!sameOrigin(request)) {
    return authErrorRedirect(request, "/sign-in", "origin", next);
  }
  try {
    const result = await signInWithPassword({
      email: String(form?.get("email") ?? ""),
      password: String(form?.get("password") ?? ""),
      ip: clientIp(request),
    });
    if (!result.ok) return authErrorRedirect(request, "/sign-in", result.code, next);
    return redirectWithSession(request, next, result.token);
  } catch (error) {
    if (error instanceof AuthConfigError) {
      return authErrorRedirect(request, "/sign-in", "config", next);
    }
    throw error;
  }
}
