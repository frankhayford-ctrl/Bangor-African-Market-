import { setOwnPassword } from "@/lib/app-auth";
import { requireProfile } from "../../_helpers";
import {
  AuthConfigError,
  authErrorRedirect,
  csrfFormValue,
  redirectWithSession,
  sameOrigin,
  verifyCsrfRequest,
} from "@/lib/auth-http";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const auth = await requireProfile(request);
  if (auth instanceof Response) {
    if (!sameOrigin(request)) {
      return authErrorRedirect(request, "/account", "origin");
    }
    return authErrorRedirect(request, "/sign-in", "invalid", "/account");
  }
  const verified = verifyCsrfRequest(request, {
    purpose: "password",
    binding: auth.profile.id,
    token: csrfFormValue(form),
  });
  if (!verified) {
    return authErrorRedirect(request, "/account", "origin");
  }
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
