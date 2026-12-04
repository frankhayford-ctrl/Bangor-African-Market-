import { sql } from "./db";
import type {
  FulfillmentType,
  Order,
  OrderItem,
  OrderStatus,
  PaymentStatus,
} from "./types";

export type IncomingOrder = {
  id: number;
  shopper_name: string;
  items_summary: string;
  total_cents: number;
  fulfillment_type: FulfillmentType;
  created_at: string;
  payment_status: PaymentStatus;
  status: OrderStatus;
};

// Cancelled orders are done. Everything else still needs a person if it is
// new (pending) or the Cash App / Zelle payment has not been confirmed.
export function orderNeedsAttention(order: {
  status: OrderStatus;
  payment_status: PaymentStatus;
}): boolean {
  if (order.status === "cancelled") return false;
  return order.status === "pending" || order.payment_status === "unpaid";
}

export function summarizeOrderItems(
  items: Array<{ quantity: number; name: string }>,
): string {
  if (items.length === 0) return "No items listed";
  return items
    .map((item) => `${Number(item.quantity)}× ${item.name}`)
    .join(", ");
}

function toIso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  const parsed = new Date(String(value));
  if (Number.isNaN(parsed.getTime())) return String(value);
  return parsed.toISOString();
}

export async function listIncomingOrders(): Promise<IncomingOrder[]> {
  const orders = await sql<Order>(
    `select * from orders
     where status <> 'cancelled'
       and (status = 'pending' or payment_status = 'unpaid')
     order by created_at asc, id asc`,
  );
  if (orders.length === 0) return [];

  const items = await sql<OrderItem>(
    `select oi.*
     from order_items oi
     join orders o on o.id = oi.order_id
     where o.status <> 'cancelled'
       and (o.status = 'pending' or o.payment_status = 'unpaid')
     order by oi.id`,
  );

  const grouped = new Map<number, OrderItem[]>();
  for (const item of items) {
    const orderId = Number(item.order_id);
    const list = grouped.get(orderId);
    if (list) list.push(item);
    else grouped.set(orderId, [item]);
  }

  return orders.map((order) => ({
    id: Number(order.id),
    shopper_name: order.shopper_name,
    items_summary: summarizeOrderItems(grouped.get(Number(order.id)) ?? []),
    total_cents: Number(order.total_cents),
    fulfillment_type: order.fulfillment_type,
    created_at: toIso(order.created_at),
    payment_status: order.payment_status,
    status: order.status,
  }));
}
