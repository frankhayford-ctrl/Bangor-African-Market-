import { sql, type QueryFn } from "./db";
import type { OrderStatus } from "./types";

const STATUSES: readonly OrderStatus[] = [
  "pending",
  "accepted",
  "ready",
  "ready_for_pickup",
  "out_for_delivery",
  "delivered",
  "picked_up",
  "cancelled",
];

export type StatusReachedAt = Partial<Record<OrderStatus, string>>;

/**
 * Record that an order entered `status`, inside the caller's transaction.
 * The first time wins. A repeated click does not move the clock.
 * Pending uses the order's placed time. Every later status uses now().
 */
export async function recordStatusReached(
  run: QueryFn,
  orderId: number,
  status: OrderStatus,
): Promise<void> {
  if (status === "pending") {
    await run(
      `insert into order_status_events (order_id, status, reached_at)
       select o.id, 'pending', o.created_at
       from orders o
       where o.id = $1
         and not exists (
           select 1 from order_status_events e
           where e.order_id = o.id and e.status = 'pending'
         )`,
      [orderId],
    );
    return;
  }

  await run(
    `insert into order_status_events (order_id, status, reached_at)
     select o.id, $2, now()
     from orders o
     where o.id = $1
       and not exists (
         select 1 from order_status_events e
         where e.order_id = o.id and e.status = $2
       )`,
    [orderId, status],
  );
}

export async function getStatusReachedAt(orderId: number): Promise<StatusReachedAt> {
  const rows = await sql<{ status: string; reached_at: unknown }>(
    `select status, reached_at
     from order_status_events
     where order_id = $1`,
    [orderId],
  );
  const events: StatusReachedAt = {};
  for (const row of rows) {
    if (!isStatus(row.status)) continue;
    const iso = toIso(row.reached_at);
    if (iso) events[row.status] = iso;
  }
  return events;
}

function isStatus(value: string): value is OrderStatus {
  return (STATUSES as readonly string[]).includes(value);
}

function toIso(value: unknown): string {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? "" : value.toISOString();
  }
  if (value == null || value === "") return "";
  const parsed = new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? "" : parsed.toISOString();
}
