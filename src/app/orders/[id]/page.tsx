import Link from "next/link";
import { notFound } from "next/navigation";
import { PaymentPill, StatusPill } from "@/components/StatusPill";
import { getCurrentProfile, canAccessStore, canAccessAdmin } from "@/lib/auth";
import { formatWhen, money, statusLabel } from "@/lib/format";
import { getOrder, getOrderItems } from "@/lib/orders";
import { sql } from "@/lib/db";
import type { Store } from "@/lib/types";

const FLOW = [
  "pending",
  "accepted",
  "ready",
  "ready_for_pickup",
  "out_for_delivery",
  "delivered",
  "picked_up",
] as const;

export default async function OrderDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ placed?: string }>;
}) {
  const { id } = await params;
  const { placed } = await searchParams;
  const orderId = Number(id);
  if (!Number.isFinite(orderId)) notFound();

  const { profile } = await getCurrentProfile();
  if (!profile) {
    return (
      <div className="panel">
        <h1 className="font-display text-3xl text-[var(--brand)]">Order</h1>
        <p className="mt-2 text-[var(--muted)]">Sign in to view this order.</p>
      </div>
    );
  }

  const order = await getOrder(orderId);
  if (!order) notFound();

  const isOwner = order.shopper_id === profile.id;
  const isStaff =
    canAccessStore(profile.role) || canAccessAdmin(profile.role);
  if (!isOwner && !isStaff && order.driver_id !== profile.id) {
    return (
      <div className="panel">
        <h1 className="font-display text-3xl text-[var(--brand)]">Order</h1>
        <p className="mt-2 text-[var(--muted)]">You do not have access to this order.</p>
      </div>
    );
  }

  const items = await getOrderItems(orderId);
  const storeRows = await sql<Store>("select * from store where id = 1");
  const store = storeRows[0];

  const steps =
    order.fulfillment_type === "pickup"
      ? ["pending", "accepted", "ready", "ready_for_pickup", "picked_up"]
      : ["pending", "accepted", "ready", "out_for_delivery", "delivered"];

  const currentIndex = steps.indexOf(order.status);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/orders" className="text-sm text-[var(--muted)] hover:text-[var(--brand)]">
            ← All orders
          </Link>
          <h1 className="mt-2 font-display text-4xl text-[var(--brand)]">
            Order #{order.id}
          </h1>
          <p className="mt-1 text-[var(--muted)]">
            Placed {formatWhen(order.created_at)} · {order.fulfillment_type}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <StatusPill status={order.status} />
          <PaymentPill status={order.payment_status} />
        </div>
      </div>

      {placed ? (
        <div className="panel border-[var(--accent)] bg-[rgba(217,119,6,0.08)]">
          <h2 className="font-display text-2xl text-[var(--brand)]">
            Order placed — pay the store
          </h2>
          <p className="mt-2 text-sm text-[var(--muted)]">
            Send <strong className="text-[var(--ink)]">{money(order.total_cents)}</strong> via
            Cash App <strong className="text-[var(--ink)]">{store?.cashapp_tag}</strong> or
            Zelle <strong className="text-[var(--ink)]">{store?.zelle_info}</strong>. The
            store will confirm payment, then prepare your order.
          </p>
        </div>
      ) : null}

      <section className="panel space-y-2" aria-label="Store decision">
        <h2 className="font-display text-2xl text-[var(--brand)]">Store decision</h2>
        {order.status === "cancelled" ? (
          <>
            <p className="font-semibold text-rose-950">Rejected / Cancelled</p>
            <p className="break-words text-sm">
              {order.reject_reason
                ? order.reject_reason
                : "The store did not accept this order."}
            </p>
          </>
        ) : order.status === "pending" ? (
          <p className="text-sm">The store has not accepted this order yet.</p>
        ) : (
          <p className="text-sm">The store accepted this order.</p>
        )}
        <p className="text-sm">
          {order.payment_status === "confirmed"
            ? "Payment confirmed."
            : "Payment not yet confirmed."}
        </p>
      </section>

      <div className="panel">
        <h2 className="font-display text-2xl text-[var(--brand)]">Status</h2>
        <ol className="mt-4 grid gap-2 sm:grid-cols-5">
          {steps.map((step, index) => {
            const done = currentIndex >= index && currentIndex !== -1;
            return (
              <li
                key={step}
                className={`rounded-xl px-3 py-3 text-sm ${
                  done
                    ? "bg-[var(--brand-soft)] text-[var(--brand-deep)]"
                    : "bg-[var(--wash)] text-[var(--muted)]"
                }`}
              >
                <p className="text-[10px] uppercase tracking-[0.16em]">
                  Step {index + 1}
                </p>
                <p className="mt-1 font-medium">
                  {statusLabel(step as (typeof FLOW)[number])}
                </p>
              </li>
            );
          })}
        </ol>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="panel space-y-3">
          <h2 className="font-display text-2xl text-[var(--brand)]">Items</h2>
          <ul className="space-y-2">
            {items.map((item) => (
              <li key={item.id} className="flex justify-between gap-3 text-sm">
                <span>
                  {item.quantity}× {item.name}
                </span>
                <span>{money(item.price_cents * item.quantity)}</span>
              </li>
            ))}
          </ul>
          <div className="border-t border-[var(--line)] pt-3 text-sm">
            <div className="flex justify-between">
              <span>Subtotal</span>
              <span>{money(order.subtotal_cents)}</span>
            </div>
            <div className="mt-1 flex justify-between">
              <span>Delivery fee</span>
              <span>{money(order.delivery_fee_cents)}</span>
            </div>
            <div className="mt-2 flex justify-between font-semibold">
              <span>Total</span>
              <span>{money(order.total_cents)}</span>
            </div>
          </div>
        </section>

        <section className="panel space-y-3">
          <h2 className="font-display text-2xl text-[var(--brand)]">Details</h2>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between gap-3">
              <dt className="text-[var(--muted)]">Contact</dt>
              <dd className="text-right">
                {order.shopper_name}
                <br />
                {order.shopper_phone}
              </dd>
            </div>
            {order.fulfillment_type === "delivery" ? (
              <div className="flex justify-between gap-3">
                <dt className="text-[var(--muted)]">Address</dt>
                <dd className="max-w-[60%] text-right">{order.delivery_address}</dd>
              </div>
            ) : (
              <div className="flex justify-between gap-3">
                <dt className="text-[var(--muted)]">Pickup</dt>
                <dd className="text-right">
                  {store?.address}, {store?.city} {store?.state}
                </dd>
              </div>
            )}
            {order.driver_name ? (
              <div className="flex justify-between gap-3">
                <dt className="text-[var(--muted)]">Driver</dt>
                <dd>{order.driver_name}</dd>
              </div>
            ) : null}
          </dl>
        </section>
      </div>
    </div>
  );
}
