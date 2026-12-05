import { sql, withTransaction } from "./db";
import { recordStatusReached } from "./status-history";
import type { Order, OrderItem, OrderStatus, Profile } from "./types";

export async function notify(
  userId: string,
  title: string,
  body: string,
  href = "",
): Promise<void> {
  await sql(
    `insert into notifications (user_id, title, body, href)
     values ($1, $2, $3, $4)`,
    [userId, title, body, href],
  );
}

export async function notifyRole(
  roles: Array<Profile["role"]>,
  title: string,
  body: string,
  href = "",
): Promise<void> {
  const people = await sql<Profile>(
    `select * from profiles where role = any($1::text[])`,
    [roles],
  );
  for (const person of people) {
    await notify(person.id, title, body, href);
  }
}

function textField(value: unknown): string {
  return value == null ? "" : String(value);
}

function centsField(value: unknown): number | null {
  if (value == null || value === "") return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return null;
  return parsed;
}

function isoField(value: unknown): string | null {
  if (value == null || value === "") return null;
  const parsed = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

export async function getOrder(id: number): Promise<Order | null> {
  const rows = await sql<Order>(
    `select o.*, d.name as driver_name, c.name as payment_confirmed_by_name
     from orders o
     left join profiles d on d.id = o.driver_id
     left join profiles c on c.id = o.payment_confirmed_by
     where o.id = $1`,
    [id],
  );
  const row = rows[0];
  if (!row) return null;
  return {
    ...row,
    reject_reason: textField(row.reject_reason),
    payment_amount_cents: centsField(row.payment_amount_cents),
    payment_confirmed_by: row.payment_confirmed_by
      ? String(row.payment_confirmed_by)
      : null,
    payment_confirmed_at: isoField(row.payment_confirmed_at),
    payment_confirmed_by_name: row.payment_confirmed_by_name
      ? String(row.payment_confirmed_by_name)
      : null,
  };
}

export async function getOrderItems(orderId: number): Promise<OrderItem[]> {
  return sql<OrderItem>(
    "select * from order_items where order_id = $1 order by id",
    [orderId],
  );
}

function isStockCommitted(value: unknown): boolean {
  return value === true || value === "t" || value === "true" || value === 1;
}

const NEXT: Partial<Record<OrderStatus, OrderStatus[]>> = {
  pending: ["accepted", "cancelled"],
  accepted: ["ready", "cancelled"],
  ready: ["ready_for_pickup", "out_for_delivery"],
  ready_for_pickup: ["picked_up"],
  out_for_delivery: ["delivered"],
};

export function allowedNextStatuses(
  current: OrderStatus,
  fulfillment: "pickup" | "delivery",
): OrderStatus[] {
  if (current === "ready") {
    return fulfillment === "pickup"
      ? ["ready_for_pickup"]
      : ["out_for_delivery"];
  }
  return NEXT[current] ?? [];
}

type LockedOrder = Order & { stock_committed: boolean };

export type StatusApplyOptions = {
  rejectReason?: string;
  onlyFrom?: OrderStatus;
  requireConfirmedPayment?: boolean;
};

export type StatusApplyResult =
  | { ok: true; order: Order; changed: boolean }
  | { ok: false; error: "not_found" }
  | { ok: false; error: "wrong_status"; status: OrderStatus }
  | { ok: false; error: "payment_required" };

export async function applyOrderStatus(
  orderId: number,
  status: OrderStatus,
  actor: Profile,
  options: StatusApplyOptions = {},
): Promise<StatusApplyResult> {
  let changed = false;
  const gate: { blocked: OrderStatus | "payment" | null } = { blocked: null };

  const found = await withTransaction(async (run) => {
    const rows = await run<LockedOrder>(
      "select * from orders where id = $1 for update",
      [orderId],
    );
    const previous = rows[0];
    if (!previous) return false;

    // A repeated click finds the row already in the requested state.
    // Leave stock, the reason, and the shopper notification alone.
    if (previous.status === status) return true;

    if (options.onlyFrom && previous.status !== options.onlyFrom) {
      gate.blocked = previous.status;
      return true;
    }

    if (
      options.requireConfirmedPayment &&
      previous.payment_status !== "confirmed"
    ) {
      gate.blocked = "payment";
      return true;
    }

    const reason = options.rejectReason ?? "";
    await run(
      `update orders
       set status = $2,
           updated_at = now(),
           reject_reason = case when $2 = 'cancelled' then $3 else reject_reason end
       where id = $1`,
      [orderId, status, reason],
    );
    await recordStatusReached(run, orderId, status);

    // Units were taken off the shelf at checkout. Put them back once, on cancel.
    if (status === "cancelled" && isStockCommitted(previous.stock_committed)) {
      const items = await run<{ product_id: number | null; quantity: number }>(
        "select product_id, quantity from order_items where order_id = $1",
        [orderId],
      );
      for (const item of items) {
        if (item.product_id == null) continue;
        await run(
          `update products
           set stock = stock + $2, updated_at = now()
           where id = $1`,
          [item.product_id, item.quantity],
        );
      }
      await run(
        "update orders set stock_committed = false, updated_at = now() where id = $1",
        [orderId],
      );
    }
    changed = true;
    return true;
  });

  if (!found) return { ok: false, error: "not_found" };
  if (gate.blocked === "payment") return { ok: false, error: "payment_required" };
  if (gate.blocked) return { ok: false, error: "wrong_status", status: gate.blocked };

  const order = await getOrder(orderId);
  if (!order) return { ok: false, error: "not_found" };
  if (!changed) return { ok: true, order, changed: false };

  const href = `/orders/${order.id}`;
  const messages: Partial<Record<OrderStatus, string>> = {
    accepted: "Your order was accepted by the store.",
    ready: "Your order is ready.",
    ready_for_pickup: "Your order is ready for pickup.",
    out_for_delivery: "Your order is out for delivery.",
    delivered: "Your order was delivered.",
    picked_up: "Your order was picked up. Enjoy!",
    cancelled: order.reject_reason
      ? `The store rejected this order. ${order.reject_reason}`
      : "Your order was cancelled.",
  };
  const body = messages[status];
  if (body) {
    await notify(order.shopper_id, `Order #${order.id}`, body, href);
  }

  if (status === "out_for_delivery" && order.driver_id) {
    await notify(
      order.driver_id,
      `Delivery #${order.id}`,
      "Head to the customer with this order.",
      `/driver/jobs/${order.id}`,
    );
  }

  if (status === "pending") {
    await notifyRole(
      ["store_owner", "admin"],
      `New order #${order.id}`,
      `${actor.name || "A shopper"} placed a new order.`,
      `/store/orders/${order.id}`,
    );
  }

  return { ok: true, order, changed: true };
}

/**
 * A driver claims a delivery. If the order is Ready, it becomes Out for
 * delivery in the same transaction as the history row. Claiming an order
 * that is already out for delivery only assigns the driver. A job already
 * assigned to someone else is left unchanged.
 */
export async function claimDelivery(
  orderId: number,
  driverId: string,
): Promise<boolean> {
  return withTransaction(async (run) => {
    const locked = await run<{ status: OrderStatus; driver_id: string | null }>(
      "select status, driver_id from orders where id = $1 for update",
      [orderId],
    );
    const previous = locked[0];
    if (!previous) return false;
    if (previous.driver_id && previous.driver_id !== driverId) return false;
    const next: OrderStatus =
      previous.status === "ready" ? "out_for_delivery" : previous.status;
    await run(
      `update orders
       set driver_id = $2,
           status = $3,
           updated_at = now()
       where id = $1`,
      [orderId, driverId, next],
    );
    if (previous.status === "ready" && next === "out_for_delivery") {
      await recordStatusReached(run, orderId, "out_for_delivery");
      return true;
    }
    return false;
  });
}

export async function setOrderStatus(
  orderId: number,
  status: OrderStatus,
  actor: Profile,
  options?: { rejectReason?: string },
): Promise<Order | null> {
  const result = await applyOrderStatus(orderId, status, actor, options);
  if (!result.ok) return null;
  return result.order;
}
