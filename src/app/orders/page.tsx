import Link from "next/link";
import { PaymentPill, StatusPill } from "@/components/StatusPill";
import { getCurrentProfile } from "@/lib/auth";
import { formatWhen, money } from "@/lib/format";
import { sql } from "@/lib/db";
import type { Notification, Order } from "@/lib/types";

export default async function OrdersPage() {
  const { profile } = await getCurrentProfile();
  if (!profile) {
    return (
      <div className="panel">
        <h1 className="font-display text-3xl text-[var(--brand)]">Orders</h1>
        <p className="mt-2 text-[var(--muted)]">Sign in to see your orders.</p>
      </div>
    );
  }

  const orders = await sql<Order>(
    "select * from orders where shopper_id = $1 order by created_at desc",
    [profile.id],
  );
  const notes = await sql<Notification>(
    "select * from notifications where user_id = $1 order by created_at desc limit 8",
    [profile.id],
  );

  return (
    <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
      <section className="space-y-4">
        <div>
          <h1 className="font-display text-4xl text-[var(--brand)]">Your orders</h1>
          <p className="mt-1 text-[var(--muted)]">
            Track status from pending through pickup or delivery.
          </p>
        </div>
        {orders.length === 0 ? (
          <div className="panel">
            <p className="text-[var(--muted)]">No orders yet.</p>
            <Link href="/#market" className="btn-primary mt-4 inline-flex">
              Start shopping
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            {orders.map((order) => (
              <Link
                key={order.id}
                href={`/orders/${order.id}`}
                className="panel block transition hover:-translate-y-0.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-display text-2xl text-[var(--brand)]">
                      Order #{order.id}
                    </p>
                    <p className="text-sm text-[var(--muted)]">
                      {formatWhen(order.created_at)} · {order.fulfillment_type}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <StatusPill status={order.status} />
                    <PaymentPill status={order.payment_status} />
                  </div>
                </div>
                <p className="mt-3 font-semibold">{money(order.total_cents)}</p>
              </Link>
            ))}
          </div>
        )}
      </section>

      <aside className="panel h-fit space-y-3">
        <h2 className="font-display text-2xl text-[var(--brand)]">Notifications</h2>
        {notes.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">No updates yet.</p>
        ) : (
          <ul className="space-y-3">
            {notes.map((note) => (
              <li key={note.id} className="rounded-xl bg-[var(--wash)] px-3 py-3">
                <p className="text-sm font-medium text-[var(--ink)]">{note.title}</p>
                <p className="mt-1 text-sm text-[var(--muted)]">{note.body}</p>
                <p className="mt-2 text-xs text-[var(--muted)]">
                  {formatWhen(note.created_at)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </aside>
    </div>
  );
}
