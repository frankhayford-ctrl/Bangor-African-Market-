import Link from "next/link";
import { notFound } from "next/navigation";
import { AcceptJobButton, OrderActions } from "@/components/OrderActions";
import { StatusPill } from "@/components/StatusPill";
import { canAccessDriver, getCurrentProfile } from "@/lib/auth";
import { formatWhen, money } from "@/lib/format";
import { getOrder, getOrderItems } from "@/lib/orders";

export default async function DriverJobPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { profile } = await getCurrentProfile();
  if (!profile || !canAccessDriver(profile.role)) {
    return (
      <div className="panel">
        <h1 className="font-display text-3xl text-[var(--brand)]">Job</h1>
        <p className="mt-2 text-[var(--muted)]">Driver access required.</p>
      </div>
    );
  }

  const { id } = await params;
  const orderId = Number(id);
  if (!Number.isFinite(orderId)) notFound();
  const order = await getOrder(orderId);
  if (!order || order.fulfillment_type !== "delivery") notFound();
  const items = await getOrderItems(orderId);

  const mine = order.driver_id === profile.id;
  const open = !order.driver_id && order.status === "ready";

  return (
    <div className="space-y-6">
      <div>
        <Link href="/driver" className="text-sm text-[var(--muted)] hover:text-[var(--brand)]">
          ← Jobs
        </Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="font-display text-4xl text-[var(--brand)]">
              Delivery #{order.id}
            </h1>
            <p className="mt-1 text-[var(--muted)]">
              Updated {formatWhen(order.updated_at)}
            </p>
          </div>
          <StatusPill status={order.status} />
        </div>
      </div>

      <div className="panel space-y-3">
        <h2 className="font-display text-2xl text-[var(--brand)]">Drop-off</h2>
        <p className="text-sm">
          <span className="text-[var(--muted)]">Customer:</span> {order.shopper_name} ·{" "}
          {order.shopper_phone}
        </p>
        <p className="text-sm">
          <span className="text-[var(--muted)]">Address:</span> {order.delivery_address}
        </p>
        <p className="text-sm">
          <span className="text-[var(--muted)]">Notes:</span>{" "}
          {order.delivery_notes || "—"}
        </p>
      </div>

      <div className="panel space-y-3">
        <h2 className="font-display text-2xl text-[var(--brand)]">Actions</h2>
        {open ? <AcceptJobButton orderId={order.id} /> : null}
        {mine ? (
          <OrderActions
            orderId={order.id}
            endpoint="/api/driver/orders/status"
            actions={
              order.status === "out_for_delivery"
                ? [{ status: "delivered", label: "Mark delivered" }]
                : order.status === "ready"
                  ? [{ status: "out_for_delivery", label: "Mark picked up / out for delivery" }]
                  : []
            }
          />
        ) : null}
        {!open && !mine ? (
          <p className="text-sm text-[var(--muted)]">
            This job is assigned to another driver.
          </p>
        ) : null}
      </div>

      <div className="panel space-y-2">
        <h2 className="font-display text-2xl text-[var(--brand)]">Order contents</h2>
        <ul className="space-y-2 text-sm">
          {items.map((item) => (
            <li key={item.id} className="flex justify-between gap-3">
              <span>
                {item.quantity}× {item.name}
              </span>
              <span>{money(item.price_cents * item.quantity)}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
