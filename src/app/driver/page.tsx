import Link from "next/link";
import { AcceptJobButton } from "@/components/OrderActions";
import { StatusPill } from "@/components/StatusPill";
import { canAccessDriver, getCurrentProfile } from "@/lib/auth";
import { isActiveDriver } from "@/lib/driver-access";
import { formatWhen, money } from "@/lib/format";
import { sql } from "@/lib/db";
import type { Order } from "@/lib/types";

export default async function DriverPage() {
  const { profile } = await getCurrentProfile();
  if (!profile || !canAccessDriver(profile.role)) {
    return (
      <div className="panel">
        <h1 className="font-display text-3xl text-[var(--brand)]">Driver</h1>
        <p className="mt-2 text-[var(--muted)]">
          Driver access required. Switch demo role to Driver, or ask admin to add
          you to the driver pool.
        </p>
      </div>
    );
  }
  if (profile.role === "driver" && !(await isActiveDriver(profile.id))) {
    return (
      <div className="panel">
        <h1 className="font-display text-3xl text-[var(--brand)]">Driver</h1>
        <p className="mt-2 text-[var(--muted)]">
          This driver account is deactivated. An admin can turn it back on from
          the driver pool.
        </p>
      </div>
    );
  }

  const available = await sql<Order>(
    `select * from orders
     where fulfillment_type = 'delivery'
       and payment_status = 'confirmed'
       and status = 'ready'
       and driver_id is null
     order by created_at asc`,
  );
  const mine = await sql<Order>(
    `select * from orders
     where driver_id = $1
       and status in ('out_for_delivery', 'ready')
     order by updated_at desc`,
    [profile.id],
  );

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-4xl text-[var(--brand)]">Driver jobs</h1>
        <p className="mt-1 text-[var(--muted)]">
          Claim ready deliveries, then mark them picked up and delivered.
        </p>
      </div>

      <section className="space-y-3">
        <h2 className="font-display text-2xl text-[var(--brand)]">Your active jobs</h2>
        {mine.length === 0 ? (
          <div className="panel text-[var(--muted)]">No active deliveries.</div>
        ) : (
          mine.map((order) => (
            <Link
              key={order.id}
              href={`/driver/jobs/${order.id}`}
              className="panel flex flex-wrap items-center justify-between gap-3"
            >
              <div>
                <p className="font-display text-xl text-[var(--brand)]">
                  Delivery #{order.id}
                </p>
                <p className="text-sm text-[var(--muted)]">
                  {order.delivery_address} · {money(order.total_cents)}
                </p>
              </div>
              <StatusPill status={order.status} />
            </Link>
          ))
        )}
      </section>

      <section className="space-y-3">
        <h2 className="font-display text-2xl text-[var(--brand)]">Available jobs</h2>
        {available.length === 0 ? (
          <div className="panel text-[var(--muted)]">
            No open delivery jobs right now.
          </div>
        ) : (
          available.map((order) => (
            <article key={order.id} className="panel space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-display text-xl text-[var(--brand)]">
                    Delivery #{order.id}
                  </p>
                  <p className="text-sm text-[var(--muted)]">
                    Ready {formatWhen(order.updated_at)} · {money(order.total_cents)}
                  </p>
                  <p className="mt-2 text-sm">{order.delivery_address}</p>
                </div>
                <StatusPill status={order.status} />
              </div>
              <div className="flex flex-wrap gap-2">
                <AcceptJobButton orderId={order.id} />
                <Link
                  href={`/driver/jobs/${order.id}`}
                  className="btn-secondary !px-3 !py-2 text-sm"
                >
                  Details
                </Link>
              </div>
            </article>
          ))
        )}
      </section>
    </div>
  );
}
