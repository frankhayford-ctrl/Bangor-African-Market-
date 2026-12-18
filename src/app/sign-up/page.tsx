import Link from "next/link";
import { AuthCard, AuthError } from "@/components/AuthCard";
import { GoogleAuthLink } from "@/components/GoogleAuthLink";
import {
  CSRF_FIELD,
  authErrorMessage,
  csrfNonceFromCookieHeader,
  csrfTokenForForm,
  safeNextPath,
  signInProviders,
} from "@/lib/auth-http";
import { headers } from "next/headers";

export const dynamic = "force-dynamic";

export default async function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const query = await searchParams;
  const next = safeNextPath(query.next);
  const message = authErrorMessage(query.error);
  const google = signInProviders().google;
  const csrf = csrfTokenForForm(
    "sign-up",
    csrfNonceFromCookieHeader((await headers()).get("cookie")),
  );

  return (
    <AuthCard
      title="Create an account"
      lede="New accounts start as shoppers. A store owner or driver role is assigned by an admin."
    >
      <AuthError message={message} />
      <GoogleAuthLink next={next} enabled={google} />
      {google ? (
        <div className="flex items-center gap-3 text-xs uppercase tracking-[0.16em] text-[var(--muted)]">
          <span className="h-px flex-1 bg-[var(--line)]" />
          or
          <span className="h-px flex-1 bg-[var(--line)]" />
        </div>
      ) : null}
      <form method="post" action="/api/auth/sign-up" className="space-y-4">
        <input type="hidden" name="next" value={next} />
        {csrf ? <input type="hidden" name={CSRF_FIELD} value={csrf} /> : null}
        <label className="field">
          <span>Name</span>
          <input name="name" type="text" autoComplete="name" maxLength={80} />
        </label>
        <label className="field">
          <span>Email</span>
          <input
            name="email"
            type="email"
            autoComplete="email"
            autoCapitalize="none"
            autoCorrect="off"
            required
          />
        </label>
        <label className="field">
          <span>Password</span>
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
          <span>Confirm password</span>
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
          Sign up
        </button>
      </form>
      <p className="text-sm text-[var(--muted)]">
        Already have an account?{" "}
        <Link
          href={`/sign-in?next=${encodeURIComponent(next)}`}
          className="font-semibold text-[var(--brand)] hover:underline"
        >
          Sign in
        </Link>
      </p>
    </AuthCard>
  );
}
