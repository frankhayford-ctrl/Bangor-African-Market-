import { setOwnPassword } from "@/lib/app-auth";
import { requireProfile } from "../../_helpers";
import {
  AuthConfigError,
  authErrorRedirect,
  redirectWithSession,
  sameOrigin,
} from "@/lib/auth-http";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!sameOrigin(request)) {
    return authErrorRedirect(request, "/account", "origin");
  }
  const auth = await requireProfile(request);
  if (auth instanceof Response) {
    return authErrorRedirect(request, "/sign-in", "invalid", "/account");
  }
  const form = await request.formData().catch(() => null);
  const nextPassword = String(form?.get("password") ?? "");
  const confirm = String(form?.get("confirm") ?? "");
  if (nextPassword !== confirm) {
    return authErrorRedirect(request, "/account", "match");
  }
  try {
    const result = await setOwnPassword({
      profileId: auth.profile.id,
      currentPassword: String(form?.get("current") ?? ""),
      newPassword: nextPassword,
    });
    if (!result.ok) return authErrorRedirect(request, "/account", result.code);
    const response = redirectWithSession(request, "/account?updated=1", result.token);
    return response;
  } catch (error) {
    if (error instanceof AuthConfigError) {
      return authErrorRedirect(request, "/account", "config");
    }
    throw error;
  }
}
