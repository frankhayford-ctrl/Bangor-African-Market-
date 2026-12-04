import Link from "next/link";
import {
  IncomingList,
  IncomingProvider,
  NeedsAttentionBanner,
} from "@/components/IncomingQueue";
import { canAccessStore, getCurrentProfile } from "@/lib/auth";
import { listIncomingOrders } from "@/lib/incoming";

export default async function IncomingOrdersPage() {
  const { profile } = await getCurrentProfile();
  if (!profile || !canAccessStore(profile.role)) {
    return (
      <div className="panel">
        <h1 className="font-display text-3xl text-[var(--brand)]">
          Incoming orders
        </h1>
        <p className="mt-2 text-[var(--muted)]">Store owner access required.</p>
      </div>
    );
  }

  const orders = await listIncomingOrders();

  return (
    <IncomingProvider initialOrders={orders}>
      <div className="space-y-6">
        <div>
          <Link
            href="/store"
            className="text-sm text-[var(--muted)] hover:text-[var(--brand)]"
          >
            ← Dashboard
          </Link>
          <h1 className="mt-2 font-display text-4xl text-[var(--brand)]">
            Incoming orders
          </h1>
          <p className="mt-1 max-w-2xl text-[var(--muted)]">
            New pending orders, and orders whose Cash App or Zelle payment is
            not confirmed yet. Oldest first, so the order that has been waiting
            longest is at the top.
          </p>
        </div>
        <NeedsAttentionBanner />
        <IncomingList />
      </div>
    </IncomingProvider>
  );
}
