import Link from "next/link";
import { RoleSwitcher } from "./RoleSwitcher";
import { demoRoleSwitchAllowed } from "@/lib/demo-role";
import { isSampleDataMode } from "@/lib/db";
import { roleLabel } from "@/lib/format";
import type { Profile } from "@/lib/types";
import {
  canAccessAdmin,
  canAccessDriver,
  canAccessStore,
} from "@/lib/auth";

export function SiteHeader({
  profile,
  cartCount,
}: {
  profile: Profile | null;
  cartCount: number;
}) {
  const sampleMode = isSampleDataMode();

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--line)] bg-[color:rgba(247,242,233,0.92)] backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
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

        <div className="flex items-center gap-3">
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
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 overflow-x-auto px-4 py-2 text-xs text-[var(--muted)] sm:px-6">
            <p>
              Signed in as{" "}
              <span className="text-[var(--ink)]">
                {profile.name || profile.email || "Guest"}
              </span>{" "}
              · {roleLabel(profile.role)}
              {sampleMode ? " · sample data" : ""}
            </p>
            <div className="flex gap-3 md:hidden">
              <Link href="/orders">Orders</Link>
              {canAccessStore(profile.role) ? <Link href="/store">Store</Link> : null}
              {canAccessDriver(profile.role) ? (
                <Link href="/driver">Driver</Link>
              ) : null}
              {canAccessAdmin(profile.role) ? <Link href="/admin">Admin</Link> : null}
            </div>
          </div>
        </div>
      ) : null}
    </header>
  );
}
