import assert from "node:assert/strict";
import { before, describe, test } from "node:test";
import { sql } from "./db";
import {
  listIncomingOrders,
  orderNeedsAttention,
  summarizeOrderItems,
} from "./incoming";
import type { FulfillmentType, OrderStatus, PaymentStatus } from "./types";

before(async () => {
  await sql("select 1 as ok");
});

describe("who needs attention", () => {
  test("pending or unpaid orders stay, paid in-progress and cancelled do not", () => {
    assert.equal(
      orderNeedsAttention({ status: "pending", payment_status: "unpaid" }),
      true,
    );
    assert.equal(
      orderNeedsAttention({ status: "pending", payment_status: "confirmed" }),
      true,
    );
    assert.equal(
      orderNeedsAttention({ status: "accepted", payment_status: "unpaid" }),
      true,
    );
    assert.equal(
      orderNeedsAttention({ status: "delivered", payment_status: "unpaid" }),
      true,
    );
    assert.equal(
      orderNeedsAttention({ status: "picked_up", payment_status: "unpaid" }),
      true,
    );
    assert.equal(
      orderNeedsAttention({ status: "accepted", payment_status: "confirmed" }),
      false,
    );
    assert.equal(
      orderNeedsAttention({ status: "ready", payment_status: "confirmed" }),
      false,
    );
    assert.equal(
      orderNeedsAttention({ status: "cancelled", payment_status: "unpaid" }),
      false,
    );
    assert.equal(
      orderNeedsAttention({ status: "cancelled", payment_status: "confirmed" }),
      false,
    );
  });

  test("item summaries list quantity and name", () => {
    assert.equal(summarizeOrderItems([]), "No items listed");
    assert.equal(
      summarizeOrderItems([
        { quantity: 2, name: "Plantains (bunch)" },
        { quantity: 1, name: "Red Palm Oil" },
      ]),
      "2× Plantains (bunch), 1× Red Palm Oil",
    );
  });
});

describe("incoming queue query", { concurrency: 1 }, () => {
  const STATUSES: OrderStatus[] = [
    "pending",
    "accepted",
    "ready",
    "ready_for_pickup",
    "out_for_delivery",
    "delivered",
    "picked_up",
    "cancelled",
  ];
  const PAYMENTS: PaymentStatus[] = ["unpaid", "confirmed"];

  test("keeps waiting orders, oldest first, with an item summary", async () => {
    const shopper = "user:incoming-queue";
    await sql(
      `insert into profiles (id, email, name, role)
       values ($1, 'queue@example.com', 'Queue Shopper', 'shopper')
       on conflict (id) do nothing`,
      [shopper],
    );
    await sql(
      `delete from order_items
       where order_id in (select id from orders where shopper_id = $1)`,
      [shopper],
    );
    await sql("delete from orders where shopper_id = $1", [shopper]);

    const expected: number[] = [];
    let minute = 0;
    for (const status of STATUSES) {
      for (const payment of PAYMENTS) {
        minute += 1;
        const createdAt = new Date(Date.UTC(2026, 11, 1, 15, minute)).toISOString();
        const detailed = status === "pending" && payment === "unpaid";
        const id = await insertOrder({
          shopperId: shopper,
          name: detailed ? "Ama Mensah" : "Queue Shopper",
          status,
          payment,
          fulfillment: detailed ? "pickup" : minute % 2 === 0 ? "delivery" : "pickup",
          totalCents: detailed ? 2297 : 1000 + minute,
          createdAt,
          items: detailed
            ? [
                { name: "Plantains (bunch)", quantity: 2, priceCents: 499 },
                { name: "Red Palm Oil", quantity: 1, priceCents: 1299 },
              ]
            : [{ name: "Egusi Seeds", quantity: 1, priceCents: 899 }],
        });
        if (orderNeedsAttention({ status, payment_status: payment })) {
          expected.push(id);
        }
      }
    }

    const listed = await listIncomingOrders();
    assert.deepEqual(
      listed.map((order) => order.id),
      expected,
    );

    const ama = listed.find((order) => order.shopper_name === "Ama Mensah");
    assert.ok(ama);
    assert.equal(ama.items_summary, "2× Plantains (bunch), 1× Red Palm Oil");
    assert.equal(ama.total_cents, 2297);
    assert.equal(ama.fulfillment_type, "pickup");
    assert.equal(ama.payment_status, "unpaid");
    assert.equal(ama.status, "pending");
    assert.equal(Number.isNaN(new Date(ama.created_at).getTime()), false);

    const delivery = listed.find((order) => order.fulfillment_type === "delivery");
    assert.ok(delivery);
  });
});

async function insertOrder(input: {
  shopperId: string;
  name: string;
  status: OrderStatus;
  payment: PaymentStatus;
  fulfillment: FulfillmentType;
  totalCents: number;
  createdAt: string;
  items: Array<{ name: string; quantity: number; priceCents: number }>;
}): Promise<number> {
  const rows = await sql<{ id: number }>(
    `insert into orders (
       shopper_id, shopper_name, shopper_email, shopper_phone,
       fulfillment_type, status, payment_status,
       subtotal_cents, delivery_fee_cents, total_cents,
       delivery_address, delivery_notes, created_at
     ) values (
       $1, $2, 'ama@example.com', '207-555-0100',
       $3, $4, $5,
       $6, 0, $6,
       '', '', $7
     ) returning id`,
    [
      input.shopperId,
      input.name,
      input.fulfillment,
      input.status,
      input.payment,
      input.totalCents,
      input.createdAt,
    ],
  );
  const id = Number(rows[0]?.id);
  assert.ok(Number.isInteger(id));
  for (const item of input.items) {
    await sql(
      `insert into order_items (order_id, product_id, name, price_cents, quantity)
       values ($1, null, $2, $3, $4)`,
      [id, item.name, item.priceCents, item.quantity],
    );
  }
  return id;
}
