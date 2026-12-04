import Link from "next/link";
import {
  IncomingList,
  IncomingProvider,
  NeedsAttentionBanner,
} from "@/components/IncomingQueue";
import { PaymentPill, StatusPill } from "@/components/StatusPill";
import { canAccessStore, getCurrentProfile } from "@/lib/auth";
import { formatWhen, money } from "@/lib/format";
import { sql } from "@/lib/db";
import { listIncomingOrders } from "@/lib/incoming";
import type { Order, Product } from "@/lib/types";

export default async function StoreDashboardPage() {
  const { profile } = await getCurrentProfile();
  if (!profile || !canAccessStore(profile.role)) {
    return (
      <div className="panel">
        <h1 className="font-display text-3xl text-[var(--brand)]">Store</h1>
        <p className="mt-2 text-[var(--muted)]">
          Store owner access required. Use the demo role switcher locally, or ask
          an admin to assign store owner.
        </p>
      </div>
    );
  }

  const incoming = await listIncomingOrders();
  const orders = await sql<Order>(
    "select * from orders order by created_at desc limit 12",
  );
  const products = await sql<Product>(
    "select * from products order by updated_at desc limit 6",
  );
  const sales = await sql<{ total: string; count: string }>(
    `select coalesce(sum(total_cents),0)::text as total,
            count(*)::text as count
     from orders
     where payment_status = 'confirmed'
       and status not in ('cancelled')`,
  );

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl text-[var(--brand)]">
            Store dashboard
          </h1>
          <p className="mt-1 text-[var(--muted)]">
            Manage incoming orders and keep the shelf stocked.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/store/incoming" className="btn-primary">
            Incoming orders
          </Link>
          <Link href="/store/inventory" className="btn-secondary">
            Inventory
          </Link>
          <Link href="/store/products" className="btn-secondary">
            Products
          </Link>
          <Link href="/store/products/new" className="btn-secondary">
            Add product
          </Link>
        </div>
      </div>

      <IncomingProvider initialOrders={incoming}>
        <section className="space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl text-[var(--brand)]">
                Incoming orders
              </h2>
              <p className="mt-1 max-w-2xl text-sm text-[var(--muted)]">
                New pending orders, and orders whose Cash App or Zelle payment
                is not confirmed yet. Oldest first.
              </p>
            </div>
            <Link
              href="/store/incoming"
              className="text-sm text-[var(--brand)]"
            >
              Open queue
            </Link>
          </div>
          <NeedsAttentionBanner />
          <IncomingList />
        </section>
      </IncomingProvider>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="panel">
          <p className="text-xs uppercase tracking-[0.16em] text-[var(--muted)]">
            Confirmed sales
          </p>
          <p className="mt-2 font-display text-3xl text-[var(--brand)]">
            {money(Number(sales[0]?.total ?? 0))}
          </p>
        </div>
        <div className="panel">
          <p className="text-xs uppercase tracking-[0.16em] text-[var(--muted)]">
            Paid orders
          </p>
          <p className="mt-2 font-display text-3xl text-[var(--brand)]">
            {sales[0]?.count ?? "0"}
          </p>
        </div>
        <div className="panel">
          <p className="text-xs uppercase tracking-[0.16em] text-[var(--muted)]">
            Active products
          </p>
          <p className="mt-2 font-display text-3xl text-[var(--brand)]">
            {products.filter((p) => p.active).length}
          </p>
        </div>
      </div>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-2xl text-[var(--brand)]">
            Recent orders
          </h2>
          <Link href="/store/orders" className="text-sm text-[var(--brand)]">
            View all
          </Link>
        </div>
        <div className="space-y-3">
          {orders.length === 0 ? (
            <div className="panel text-[var(--muted)]">No orders yet.</div>
          ) : (
            orders.map((order) => (
              <Link
                key={order.id}
                href={`/store/orders/${order.id}`}
                className="panel flex flex-wrap items-center justify-between gap-3 transition hover:-translate-y-0.5"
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
            ))
          )}
        </div>
      </section>
    </div>
  );
}
