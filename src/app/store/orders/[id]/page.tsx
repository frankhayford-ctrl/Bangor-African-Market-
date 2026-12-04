import Link from "next/link";
import { notFound } from "next/navigation";
import {
  OrderActions,
  PaymentDecision,
  PendingOrderActions,
} from "@/components/OrderActions";
import { OrderTracker } from "@/components/OrderTracker";
import { PaymentPill, StatusPill } from "@/components/StatusPill";
import { canAccessStore, getCurrentProfile } from "@/lib/auth";
import { formatWhen, money } from "@/lib/format";
import { allowedNextStatuses, getOrder, getOrderItems } from "@/lib/orders";
import { trackerForOrder } from "@/lib/tracker";

export default async function StoreOrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { profile } = await getCurrentProfile();
  if (!profile || !canAccessStore(profile.role)) {
    return (
      <div className="panel">
        <h1 className="font-display text-3xl text-[var(--brand)]">Order</h1>
        <p className="mt-2 text-[var(--muted)]">Store owner access required.</p>
      </div>
    );
  }

  const { id } = await params;
  const orderId = Number(id);
  if (!Number.isFinite(orderId)) notFound();
  const order = await getOrder(orderId);
  if (!order) notFound();
  const items = await getOrderItems(orderId);
  const next = allowedNextStatuses(order.status, order.fulfillment_type).filter(
    (status) =>
      order.status !== "pending" ||
      (status !== "accepted" && status !== "cancelled"),
  );

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/store/orders"
          className="text-sm text-[var(--muted)] hover:text-[var(--brand)]"
        >
          ← Orders
        </Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="font-display text-4xl text-[var(--brand)]">
              Order #{order.id}
            </h1>
            <p className="mt-1 text-[var(--muted)]">
              {order.shopper_name} · {order.shopper_phone} ·{" "}
              {formatWhen(order.created_at)}
            </p>
          </div>
          <div className="flex gap-2">
            <StatusPill status={order.status} />
            <PaymentPill status={order.payment_status} />
          </div>
        </div>
      </div>

      <section className="panel">
        <h2 className="font-display text-2xl text-[var(--brand)]">Status</h2>
        <div className="mt-4">
          <OrderTracker model={trackerForOrder(order)} />
        </div>
      </section>

      <div className="panel space-y-4">
        <h2 className="font-display text-2xl text-[var(--brand)]">Actions</h2>
        {order.status === "cancelled" ? (
          <p className="text-sm text-rose-950">
            Rejected / Cancelled
            {order.reject_reason ? ` — ${order.reject_reason}` : "."}
          </p>
        ) : null}
        <PaymentDecision
          orderId={order.id}
          status={order.status}
          paymentStatus={order.payment_status}
          amountCents={
            order.payment_amount_cents == null
              ? null
              : Number(order.payment_amount_cents)
          }
          confirmedByName={order.payment_confirmed_by_name ?? null}
          confirmedAt={order.payment_confirmed_at}
        />
        {order.status === "pending" ? (
          <PendingOrderActions
            orderId={order.id}
            paymentStatus={order.payment_status}
          />
        ) : null}
        <OrderActions
          orderId={order.id}
          endpoint="/api/store/orders/status"
          actions={next.map((status) => ({
            status,
            label: status === "cancelled" ? "Cancel order" : undefined,
          }))}
        />
        {order.fulfillment_type === "delivery" && order.status !== "cancelled" ? (
          <p className="text-sm text-[var(--muted)]">
            When the order is Ready, mark it Out for delivery after a driver is
            assigned — or let the driver claim it from the driver board.
          </p>
        ) : null}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="panel space-y-3">
          <h2 className="font-display text-2xl text-[var(--brand)]">Items</h2>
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
          <p className="border-t border-[var(--line)] pt-3 font-semibold">
            Total {money(order.total_cents)}
          </p>
        </section>
        <section className="panel space-y-2 text-sm">
          <h2 className="font-display text-2xl text-[var(--brand)]">Fulfillment</h2>
          <p>
            <span className="text-[var(--muted)]">Type:</span>{" "}
            {order.fulfillment_type}
          </p>
          {order.fulfillment_type === "delivery" ? (
            <>
              <p>
                <span className="text-[var(--muted)]">Address:</span>{" "}
                {order.delivery_address}
              </p>
              <p>
                <span className="text-[var(--muted)]">Notes:</span>{" "}
                {order.delivery_notes || "—"}
              </p>
              <p>
                <span className="text-[var(--muted)]">Driver:</span>{" "}
                {order.driver_name || "Unassigned"}
              </p>
            </>
          ) : null}
        </section>
      </div>
    </div>
  );
}
