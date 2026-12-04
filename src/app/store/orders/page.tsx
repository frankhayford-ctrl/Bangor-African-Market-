import Link from "next/link";
import { PaymentPill, StatusPill } from "@/components/StatusPill";
import { canAccessStore, getCurrentProfile } from "@/lib/auth";
import { formatWhen, money } from "@/lib/format";
import { sql } from "@/lib/db";
import type { Order } from "@/lib/types";

export default async function StoreOrdersPage() {
  const { profile } = await getCurrentProfile();
  if (!profile || !canAccessStore(profile.role)) {
    return (
      <div className="panel">
        <h1 className="font-display text-3xl text-[var(--brand)]">Orders</h1>
        <p className="mt-2 text-[var(--muted)]">Store owner access required.</p>
      </div>
    );
  }

  const orders = await sql<Order>(
    "select * from orders order by created_at desc",
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href="/store" className="text-sm text-[var(--muted)] hover:text-[var(--brand)]">
            ← Dashboard
          </Link>
          <h1 className="mt-2 font-display text-4xl text-[var(--brand)]">
            All orders
          </h1>
        </div>
        <Link href="/store/incoming" className="btn-secondary">
          Incoming queue
        </Link>
      </div>
      <div className="space-y-3">
        {orders.map((order) => (
          <Link
            key={order.id}
            href={`/store/orders/${order.id}`}
            className="panel flex flex-wrap items-center justify-between gap-3"
          >
            <div>
              <p className="font-display text-xl text-[var(--brand)]">
                #{order.id} · {order.shopper_name}
              </p>
              <p className="text-sm text-[var(--muted)]">
                {formatWhen(order.created_at)} · {order.fulfillment_type} ·{" "}
                {money(order.total_cents)}
              </p>
            </div>
            <div className="flex gap-2">
              <StatusPill status={order.status} />
              <PaymentPill status={order.payment_status} />
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
