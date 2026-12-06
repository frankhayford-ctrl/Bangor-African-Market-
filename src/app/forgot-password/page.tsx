import Link from "next/link";
import { AuthCard } from "@/components/AuthCard";

export const dynamic = "force-dynamic";

export default function ForgotPasswordPage() {
  return (
    <AuthCard
      title="Reset a password"
      lede="Email delivery is not set up. This app does not send password-reset mail, because that needs a paid email service."
    >
      <div className="space-y-3 rounded-xl bg-[var(--wash)] px-3 py-3 text-sm text-[var(--ink)]">
        <p className="font-semibold">What you can do instead</p>
        <ul className="list-disc space-y-2 pl-5 text-[var(--muted)]">
          <li>
            If you are already signed in, open{" "}
            <Link href="/account" className="font-semibold text-[var(--brand)] hover:underline">
              Account
            </Link>{" "}
            and set a new password.
          </li>
          <li>
            Otherwise, ask an admin. On the Admin page they can set a temporary
            password for your email and share it with you directly. It is shown
            once and is not emailed.
          </li>
        </ul>
      </div>
      <p className="text-sm text-[var(--muted)]">
        <Link href="/sign-in" className="font-semibold text-[var(--brand)] hover:underline">
          Back to sign in
        </Link>
      </p>
    </AuthCard>
  );
}
