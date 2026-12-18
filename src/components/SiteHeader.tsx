import Link from "next/link";
import { RoleSwitcher } from "./RoleSwitcher";
import { demoRoleSwitchAllowed } from "@/lib/demo-role";
import { isSampleDataMode } from "@/lib/db";
import { roleLabel } from "@/lib/format";
import type { AuthSource } from "@/lib/auth";
import type { Profile } from "@/lib/types";
import { CSRF_FIELD, csrfTokenForForm } from "@/lib/auth-http";
import {
  canAccessAdmin,
  canAccessDriver,
  canAccessStore,
} from "@/lib/auth";

export function SiteHeader({
  profile,
  cartCount,
  authSource,
}: {
  profile: Profile | null;
  cartCount: number;
  authSource: AuthSource | null;
}) {
  const sampleMode = isSampleDataMode();
  const email = profile?.email || profile?.name || "";

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--line)] bg-[color:rgba(247,242,233,0.92)] backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link href="/" className="group min-w-0">
          <p className="font-display text-xl leading-none text-[var(--brand)] sm:text-2xl">
            Bangor African Market
          </p>
          <p className="mt-1 truncate text-[11px] uppercase tracking-[0.18em] text-[var(--muted)]">
            Bangor, Maine
          </p>
        </Link>

        <nav className="hidden items-center gap-5 text-sm text-[var(--ink)] md:flex">
          <Link href="/#market" className="hover:text-[var(--brand)]">
            Shop
          </Link>
          <Link href="/orders" className="hover:text-[var(--brand)]">
            Orders
          </Link>
          {profile && canAccessStore(profile.role) ? (
            <Link href="/store" className="hover:text-[var(--brand)]">
              Store
            </Link>
          ) : null}
          {profile && canAccessDriver(profile.role) ? (
            <Link href="/driver" className="hover:text-[var(--brand)]">
              Driver
            </Link>
          ) : null}
          {profile && canAccessAdmin(profile.role) ? (
            <Link href="/admin" className="hover:text-[var(--brand)]">
              Admin
            </Link>
          ) : null}
        </nav>

        <div className="flex flex-wrap items-center justify-end gap-2 sm:gap-3">
          {profile ? (
            <span className="hidden max-w-[12rem] truncate text-xs text-[var(--muted)] sm:inline">
              {email}
            </span>
          ) : (
            <>
              <Link
                href="/sign-in"
                className="text-sm font-semibold text-[var(--brand)] hover:underline"
              >
                Sign in
              </Link>
              <Link href="/sign-up" className="btn-primary !px-3 !py-2 text-sm">
                Sign up
              </Link>
            </>
          )}
          {profile ? (
            <Link
              href="/account"
              className="text-sm font-semibold text-[var(--ink)] hover:text-[var(--brand)]"
            >
              Account
            </Link>
          ) : null}
          {profile && authSource === "app" ? (
            <div className="hidden md:block">
              <SignOutButton profileId={profile.id} />
            </div>
          ) : null}
          {profile ? (
            <RoleSwitcher current={profile.role} enabled={demoRoleSwitchAllowed()} />
          ) : null}
          <Link href="/cart" className="btn-secondary !px-3 !py-2 text-sm">
            Cart{cartCount > 0 ? ` (${cartCount})` : ""}
          </Link>
        </div>
      </div>
      {profile ? (
        <div className="border-t border-[var(--line)] bg-[var(--wash)]/70">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-2 text-xs text-[var(--muted)] sm:px-6">
            <p className="min-w-0 break-all">
              <span className="text-[var(--ink)]">{email || "Signed in"}</span>
              {" · "}
              {roleLabel(profile.role)}
              {sampleMode ? " · sample data" : ""}
            </p>
            <div className="flex shrink-0 items-center gap-3 md:hidden">
              <Link href="/orders">Orders</Link>
              {canAccessStore(profile.role) ? <Link href="/store">Store</Link> : null}
              {canAccessDriver(profile.role) ? <Link href="/driver">Driver</Link> : null}
              {canAccessAdmin(profile.role) ? <Link href="/admin">Admin</Link> : null}
              {authSource === "app" ? <SignOutButton profileId={profile.id} /> : null}
            </div>
          </div>
        </div>
      ) : null}
    </header>
  );
}

function SignOutButton({ profileId }: { profileId: string }) {
  const csrf = csrfTokenForForm("sign-out", profileId);
  return (
    <form method="post" action="/api/auth/sign-out">
      {csrf ? <input type="hidden" name={CSRF_FIELD} value={csrf} /> : null}
      <button type="submit" className="text-sm font-semibold text-[var(--brand)] hover:underline">
        Sign out
      </button>
    </form>
  );
}
