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

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const query = await searchParams;
  const next = safeNextPath(query.next);
  const message = authErrorMessage(query.error);
  const google = signInProviders().google;
  const csrf = csrfTokenForForm(
    "sign-in",
    csrfNonceFromCookieHeader((await headers()).get("cookie")),
  );

  return (
    <AuthCard
      title="Sign in"
      lede="Use your email and password. Browsing the market does not need an account."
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
      <form method="post" action="/api/auth/sign-in" className="space-y-4">
        <input type="hidden" name="next" value={next} />
        {csrf ? <input type="hidden" name={CSRF_FIELD} value={csrf} /> : null}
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
            autoComplete="current-password"
            required
            minLength={10}
            maxLength={128}
          />
        </label>
        <button type="submit" className="btn-primary w-full">
          Sign in
        </button>
      </form>
      <p className="text-sm text-[var(--muted)]">
        <Link href="/forgot-password" className="font-semibold text-[var(--brand)] hover:underline">
          Forgot password?
        </Link>
      </p>
      <p className="text-sm text-[var(--muted)]">
        New here?{" "}
        <Link
          href={`/sign-up?next=${encodeURIComponent(next)}`}
          className="font-semibold text-[var(--brand)] hover:underline"
        >
          Create an account
        </Link>
      </p>
    </AuthCard>
  );
}
