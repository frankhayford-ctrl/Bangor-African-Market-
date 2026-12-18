import { AuthCard, AuthError } from "@/components/AuthCard";
import { getCurrentProfile } from "@/lib/auth";
import { hasPassword } from "@/lib/app-auth";
import {
  CSRF_FIELD,
  authErrorMessage,
  csrfTokenForForm,
  redirectTargetForShopper,
} from "@/lib/auth-http";
import { roleLabel } from "@/lib/format";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; updated?: string }>;
}) {
  const { profile, authSource } = await getCurrentProfile();
  const destination = redirectTargetForShopper(profile, "/account");
  if (destination) redirect(destination);
  if (!profile) redirect("/sign-in?next=%2Faccount");

  const query = await searchParams;
  const message = authErrorMessage(query.error);
  const passwordSet = await hasPassword(profile.id);
  const platform = authSource === "platform";
  const csrf = csrfTokenForForm("password", profile.id);

  return (
    <AuthCard
      title="Account"
      lede={
        passwordSet
          ? "Change the password you use with email sign-in."
          : "Set a password so you can sign in after the app is public."
      }
    >
      <div className="rounded-xl bg-[var(--wash)] px-3 py-3 text-sm">
        <p className="font-medium text-[var(--ink)]">{profile.email || "No email"}</p>
        <p className="mt-1 text-[var(--muted)]">{roleLabel(profile.role)}</p>
      </div>
      {platform && !passwordSet ? (
        <p className="text-sm text-[var(--muted)]">
          You are signed in through the private app gate. Set a password now.
          After the app is made public, that gate stops telling us who you are,
          and this password is how you get back in.
        </p>
      ) : null}
      {platform && passwordSet ? (
        <p className="text-sm text-[var(--muted)]">
          A password is already set. While the app stays private, the platform
          sign-in still takes precedence over it.
        </p>
      ) : null}
      {query.updated === "1" ? (
        <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          Password saved.
        </p>
      ) : null}
      <AuthError message={message} />
      <form method="post" action="/api/auth/password" className="space-y-4">
        {csrf ? <input type="hidden" name={CSRF_FIELD} value={csrf} /> : null}
        {passwordSet ? (
          <label className="field">
            <span>Current password</span>
            <input
              name="current"
              type="password"
              autoComplete="current-password"
              required
              maxLength={128}
            />
          </label>
        ) : null}
        <label className="field">
          <span>New password</span>
          <input
            name="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={10}
            maxLength={128}
          />
        </label>
        <label className="field">
          <span>Confirm new password</span>
          <input
            name="confirm"
            type="password"
            autoComplete="new-password"
            required
            minLength={10}
            maxLength={128}
          />
        </label>
        <p className="text-xs text-[var(--muted)]">
          At least 10 characters, with a letter and a number.
        </p>
        <button type="submit" className="btn-primary w-full">
          {passwordSet ? "Change password" : "Set password"}
        </button>
      </form>
    </AuthCard>
  );
}
