import { sql, withTransaction } from "./db";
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

export async function getOrder(id: number): Promise<Order | null> {
  const rows = await sql<Order>(
    `select o.*, d.name as driver_name
     from orders o
     left join profiles d on d.id = o.driver_id
     where o.id = $1`,
    [id],
  );
  return rows[0] ?? null;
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

export async function setOrderStatus(
  orderId: number,
  status: OrderStatus,
  actor: Profile,
): Promise<Order | null> {
  const found = await withTransaction(async (run) => {
    const rows = await run<Order & { stock_committed: boolean }>(
      "select * from orders where id = $1 for update",
      [orderId],
    );
    const previous = rows[0];
    if (!previous) return false;

    await run(
      "update orders set status = $2, updated_at = now() where id = $1",
      [orderId, status],
    );

    // Units were taken off the shelf at checkout. Put them back once, on cancel.
    if (
      status === "cancelled" &&
      previous.status !== "cancelled" &&
      isStockCommitted(previous.stock_committed)
    ) {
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
    return true;
  });
  if (!found) return null;

  const order = await getOrder(orderId);
  if (!order) return null;

  const href = `/orders/${order.id}`;
  const messages: Partial<Record<OrderStatus, string>> = {
    accepted: "Your order was accepted by the store.",
    ready: "Your order is ready.",
    ready_for_pickup: "Your order is ready for pickup.",
    out_for_delivery: "Your order is out for delivery.",
    delivered: "Your order was delivered.",
    picked_up: "Your order was picked up. Enjoy!",
    cancelled: "Your order was cancelled.",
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

  return order;
}
