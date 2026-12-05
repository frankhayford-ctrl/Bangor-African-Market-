import assert from "node:assert/strict";
import { before, describe, test } from "node:test";
import { placeOrder } from "./checkout";
import { sql } from "./db";
import { acceptPendingOrder, confirmManualPayment, rejectPendingOrder } from "./decisions";
import { claimDelivery, getOrder, setOrderStatus } from "./orders";
import { getStatusReachedAt } from "./status-history";
import type { OrderStatus, Profile, Role } from "./types";

before(async () => {
  await sql("select 1 as ok");
});

describe("order status history", { concurrency: 1 }, () => {
  test("placing an order records Pending at the placed time", async () => {
    const shopper = await ensurePerson("user:hist-place", "shopper", "Ama Boateng");
    const orderId = await place(shopper.id, "pickup");
    const order = await getOrder(orderId);
    const events = await getStatusReachedAt(orderId);
    assert.equal(events.pending, toIso(order?.created_at));
    assert.equal(events.accepted, undefined);
  });

  test("a refused accept does not record Accepted", async () => {
    const shopper = await ensurePerson("user:hist-refuse", "shopper", "Ama Boateng");
    const owner = await ensurePerson("user:hist-refuse-owner", "store_owner", "Ada Owner");
    const orderId = await place(shopper.id, "pickup");
    const denied = await acceptPendingOrder(owner, orderId);
    assert.equal(denied.ok, false);
    const events = await getStatusReachedAt(orderId);
    assert.equal(events.accepted, undefined);
    assert.ok(events.pending);
  });

  test("delivery records every step, and a repeat does not move the clock", async () => {
    const shopper = await ensurePerson("user:hist-delivery", "shopper", "Ama Boateng");
    const owner = await ensurePerson("user:hist-delivery-owner", "store_owner", "Ada Owner");
    const driver = await ensurePerson("user:hist-driver", "driver", "Delivery Dan");
    const orderId = await place(shopper.id, "delivery");
    await confirmManualPayment(owner, orderId, "8.99");
    assert.equal((await acceptPendingOrder(owner, orderId)).ok, true);
    assert.equal((await setOrderStatus(orderId, "ready", owner))?.status, "ready");

    const beforeClaim = await getStatusReachedAt(orderId);
    assert.equal(await claimDelivery(orderId, driver.id), true);
    const afterClaim = await getStatusReachedAt(orderId);
    assert.ok(afterClaim.out_for_delivery);
    assert.equal(afterClaim.pending, beforeClaim.pending);
    assert.equal(afterClaim.ready, beforeClaim.ready);

    assert.equal(await claimDelivery(orderId, driver.id), false);
    const claimedAgain = await getStatusReachedAt(orderId);
    assert.equal(claimedAgain.out_for_delivery, afterClaim.out_for_delivery);

    assert.equal((await setOrderStatus(orderId, "delivered", driver))?.status, "delivered");
    const done = await getStatusReachedAt(orderId);
    await setOrderStatus(orderId, "delivered", driver);
    assert.equal((await getStatusReachedAt(orderId)).delivered, done.delivered);

    const path: OrderStatus[] = [
      "pending",
      "accepted",
      "ready",
      "out_for_delivery",
      "delivered",
    ];
    for (const status of path) assert.ok(done[status], status);
    for (let i = 1; i < path.length; i += 1) {
      const previous = Date.parse(done[path[i - 1]] ?? "");
      const current = Date.parse(done[path[i]] ?? "");
      assert.ok(current >= previous, `${path[i]} is before ${path[i - 1]}`);
    }
    assert.equal(done.ready_for_pickup, undefined);
    assert.equal(done.picked_up, undefined);
    assert.equal(done.cancelled, undefined);
  });

  test("pickup records ready for pickup and picked up", async () => {
    const shopper = await ensurePerson("user:hist-pickup", "shopper", "Ama Boateng");
    const owner = await ensurePerson("user:hist-pickup-owner", "store_owner", "Ada Owner");
    const orderId = await place(shopper.id, "pickup");
    await confirmManualPayment(owner, orderId, "4.49");
    await acceptPendingOrder(owner, orderId);
    await setOrderStatus(orderId, "ready", owner);
    await setOrderStatus(orderId, "ready_for_pickup", owner);
    await setOrderStatus(orderId, "picked_up", owner);
    const events = await getStatusReachedAt(orderId);
    for (const status of ["pending", "accepted", "ready", "ready_for_pickup", "picked_up"] as const) {
      assert.ok(events[status], status);
    }
    assert.equal(events.out_for_delivery, undefined);
    assert.equal(events.delivered, undefined);
  });

  test("reject from pending records cancelled and not accepted", async () => {
    const shopper = await ensurePerson("user:hist-reject", "shopper", "Ama Boateng");
    const owner = await ensurePerson("user:hist-reject-owner", "store_owner", "Ada Owner");
    const orderId = await place(shopper.id, "pickup");
    const rejected = await rejectPendingOrder(owner, orderId, "");
    assert.equal(rejected.ok, true);
    const events = await getStatusReachedAt(orderId);
    assert.ok(events.pending);
    assert.ok(events.cancelled);
    assert.equal(events.accepted, undefined);
  });

  test("cancel after accept keeps both times", async () => {
    const shopper = await ensurePerson("user:hist-cancel", "shopper", "Ama Boateng");
    const owner = await ensurePerson("user:hist-cancel-owner", "store_owner", "Ada Owner");
    const orderId = await place(shopper.id, "pickup");
    await confirmManualPayment(owner, orderId, "4.49");
    await acceptPendingOrder(owner, orderId);
    const acceptedAt = (await getStatusReachedAt(orderId)).accepted;
    await setOrderStatus(orderId, "cancelled", owner);
    const events = await getStatusReachedAt(orderId);
    assert.equal(events.accepted, acceptedAt);
    assert.ok(events.cancelled);
    assert.ok(Date.parse(events.cancelled) >= Date.parse(events.accepted ?? ""));
  });

  test("backfill writes Pending from the placed time and leaves the rest blank", async () => {
    const shopper = await ensurePerson("user:hist-backfill", "shopper", "Ama Boateng");
    const placed = "2026-11-02T15:04:00.000Z";
    const inserted = await sql<{ id: number }>(
      `insert into orders (
         shopper_id, shopper_name, shopper_email, shopper_phone,
         fulfillment_type, status, payment_status,
         subtotal_cents, delivery_fee_cents, total_cents,
         delivery_address, delivery_notes, created_at
       ) values (
         $1, 'Ama', 'ama@example.com', '207-555-0101',
         'delivery', 'delivered', 'confirmed',
         500, 499, 999, '1 Main St', '', $2
       ) returning id`,
      [shopper.id, placed],
    );
    const orderId = Number(inserted[0]?.id);
    await sql("delete from order_status_events where order_id = $1", [orderId]);
    await sql(
      `insert into order_status_events (order_id, status, reached_at)
       select o.id, 'pending', o.created_at
       from orders o
       where not exists (
         select 1 from order_status_events e
         where e.order_id = o.id and e.status = 'pending'
       )`,
    );
    const events = await getStatusReachedAt(orderId);
    assert.equal(events.pending, placed);
    assert.equal(Object.keys(events).join(","), "pending");
  });
});

async function place(shopperId: string, fulfillment: "pickup" | "delivery") {
  const product = await sql<{ id: number }>(
    "select id from products where name = 'Chin Chin'",
  );
  assert.ok(product[0]);
  await sql("update products set stock = 40 where id = $1", [product[0].id]);
  await sql("delete from cart_items where shopper_id = $1", [shopperId]);
  await sql(
    `insert into cart_items (shopper_id, product_id, quantity) values ($1, $2, 1)`,
    [shopperId, product[0].id],
  );
  const placed = await placeOrder({
    shopperId,
    fulfillmentType: fulfillment,
    name: "Ama Boateng",
    email: `${shopperId}@example.com`,
    phone: "207-555-0148",
    deliveryAddress: fulfillment === "delivery" ? "18 Hammond St, Bangor ME" : "",
    deliveryNotes: "",
  });
  return placed.orderId;
}

async function ensurePerson(id: string, role: Role, name: string): Promise<Profile> {
  await sql(
    `insert into profiles (id, email, name, phone, role)
     values ($1, $2, $3, '207-555-0148', $4)
     on conflict (id) do update
       set email = excluded.email, name = excluded.name, role = excluded.role`,
    [id, `${id}@example.com`, name, role],
  );
  return {
    id,
    email: `${id}@example.com`,
    name,
    phone: "207-555-0148",
    role,
    created_at: new Date().toISOString(),
  };
}

function toIso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return new Date(String(value)).toISOString();
}
