import assert from "node:assert/strict";
import { before, describe, test } from "node:test";
import { placeOrder } from "./checkout";
import {
  acceptPendingOrder,
  confirmManualPayment,
  parseRejectReason,
  parseSeenAmount,
  rejectPendingOrder,
  undoPaymentConfirmation,
} from "./decisions";
import { sql } from "./db";
import { getOrder, setOrderStatus } from "./orders";
import type { Profile, Role } from "./types";

before(async () => {
  await sql("select 1 as ok");
});

describe("order decisions", { concurrency: 1 }, () => {
  test("amount and reason stay plain and short", () => {
    assert.deepEqual(parseSeenAmount(""), { ok: true, cents: null });
    assert.deepEqual(parseSeenAmount("18.50"), { ok: true, cents: 1850 });
    assert.deepEqual(parseSeenAmount(18.5), { ok: true, cents: 1850 });
    assert.deepEqual(parseSeenAmount(" 0.5 "), { ok: true, cents: 50 });
    assert.equal(parseSeenAmount("100000").ok, true);
    for (const bad of ["$18.50", "18.555", "cashtag $store", "1e2", -1, "08.50"]) {
      const parsed = parseSeenAmount(bad);
      assert.equal(parsed.ok, false, String(bad));
    }
    assert.equal(parseSeenAmount("100000.01").ok, false);

    assert.deepEqual(parseRejectReason(undefined), { ok: true, reason: "" });
    assert.deepEqual(parseRejectReason("  Out of\nstock  "), {
      ok: true,
      reason: "Out of stock",
    });
    assert.equal(parseRejectReason("x".repeat(201)).ok, false);
    assert.equal(parseRejectReason(18).ok, false);
  });

  test("reject restores reserved stock once", async () => {
    const shopper = await ensurePerson("user:reject-shopper", "shopper", "Kojo Mensah");
    const owner = await ensurePerson("user:reject-owner", "store_owner", "Ada Owner");
    const { productId, orderId } = await reserve("Suya Spice", shopper.id, 2);
    assert.equal(await onHand(productId), 8);

    const first = await rejectPendingOrder(
      owner,
      orderId,
      "Out of suya spice today",
    );
    assert.equal(first.ok && first.already, false);
    assert.equal(await onHand(productId), 10);

    const rejected = await getOrder(orderId);
    assert.equal(rejected?.status, "cancelled");
    assert.equal(rejected?.reject_reason, "Out of suya spice today");
    assert.equal(await committed(orderId), false);
    assert.equal(
      await noteCount(
        shopper.id,
        "The store rejected this order. Out of suya spice today",
      ),
      1,
    );

    const second = await rejectPendingOrder(owner, orderId, "A different reason");
    assert.equal(second.ok && second.already, true);
    assert.equal(await onHand(productId), 10);
    assert.equal((await getOrder(orderId))?.reject_reason, "Out of suya spice today");
    assert.equal(
      await noteCount(
        shopper.id,
        "The store rejected this order. Out of suya spice today",
      ),
      1,
    );

    await setOrderStatus(orderId, "cancelled", owner);
    assert.equal(await onHand(productId), 10);

    const again = await reserve("Dried Stockfish", shopper.id, 1);
    const racedResults = await Promise.all([
      rejectPendingOrder(owner, again.orderId, "First note"),
      rejectPendingOrder(owner, again.orderId, "Second note"),
    ]);
    assert.equal(racedResults.every((result) => result.ok), true);
    assert.equal(
      racedResults.filter((result) => result.ok && result.already).length,
      1,
    );
    assert.equal(await onHand(again.productId), 10);
    const raced = await getOrder(again.orderId);
    assert.equal(raced?.status, "cancelled");
    assert.ok(
      raced?.reject_reason === "First note" || raced?.reject_reason === "Second note",
    );

    const untouched = await reserve("Jollof Rice Mix", shopper.id, 1);
    await sql(
      "update orders set stock_committed = false where id = $1",
      [untouched.orderId],
    );
    assert.equal(await onHand(untouched.productId), 9);
    const skipped = await rejectPendingOrder(owner, untouched.orderId, "");
    assert.equal(skipped.ok && skipped.already, false);
    assert.equal(await onHand(untouched.productId), 9);
    assert.equal((await getOrder(untouched.orderId))?.reject_reason, "");
  });

  test("payment confirm and undo record the amount once, until the order is accepted", async () => {
    const shopper = await ensurePerson("user:pay-shopper", "shopper", "Ama Mensah");
    const owner = await ensurePerson("user:pay-owner", "store_owner", "Ada Owner");
    const admin = await ensurePerson("user:pay-admin", "admin", "Platform Admin");
    const { productId, orderId } = await reserve("Ground Crayfish", shopper.id, 1);
    assert.equal(await onHand(productId), 9);

    const bad = await confirmManualPayment(owner, orderId, "$18.50");
    assert.equal(bad.ok, false);
    assert.equal((await getOrder(orderId))?.payment_status, "unpaid");

    const confirmed = await confirmManualPayment(owner, orderId, "18.50");
    assert.equal(confirmed.ok && confirmed.already, false);
    const paid = await getOrder(orderId);
    assert.equal(paid?.payment_status, "confirmed");
    assert.equal(paid?.payment_amount_cents, 1850);
    assert.equal(paid?.payment_confirmed_by, owner.id);
    assert.equal(paid?.payment_confirmed_by_name, "Ada Owner");
    assert.equal(paid?.status, "pending");
    assert.ok(paid?.payment_confirmed_at);
    assert.equal(
      await noteCount(
        shopper.id,
        "Payment confirmed. The store is preparing your order.",
      ),
      1,
    );

    await sql(
      "update orders set payment_confirmed_at = '2020-01-01T00:00:00.000Z' where id = $1",
      [orderId],
    );
    const replay = await confirmManualPayment(admin, orderId, "1.00");
    assert.equal(replay.ok && replay.already, true);
    const still = await getOrder(orderId);
    assert.equal(still?.payment_amount_cents, 1850);
    assert.equal(still?.payment_confirmed_by, owner.id);
    assert.equal(still?.payment_confirmed_at?.startsWith("2020-01-01"), true);
    assert.equal(
      await noteCount(
        shopper.id,
        "Payment confirmed. The store is preparing your order.",
      ),
      1,
    );

    const undone = await undoPaymentConfirmation(owner, orderId);
    assert.equal(undone.ok && undone.already, false);
    const cleared = await getOrder(orderId);
    assert.equal(cleared?.payment_status, "unpaid");
    assert.equal(cleared?.payment_amount_cents, null);
    assert.equal(cleared?.payment_confirmed_by, null);
    assert.equal(cleared?.payment_confirmed_at, null);
    assert.equal(await noteCount(shopper.id, "Payment is not confirmed yet."), 1);

    const undoAgain = await undoPaymentConfirmation(admin, orderId);
    assert.equal(undoAgain.ok && undoAgain.already, true);
    assert.equal(await noteCount(shopper.id, "Payment is not confirmed yet."), 1);

    const tooSoon = await acceptPendingOrder(owner, orderId);
    assert.equal(tooSoon.ok, false);
    if (!tooSoon.ok) {
      assert.equal(tooSoon.error, "Confirm payment before progressing this order");
    }
    assert.equal((await getOrder(orderId))?.status, "pending");
    assert.equal(await onHand(productId), 9);

    const reconfirmed = await confirmManualPayment(owner, orderId, "");
    assert.equal(reconfirmed.ok && reconfirmed.already, false);
    assert.equal((await getOrder(orderId))?.payment_amount_cents, null);

    const accepted = await acceptPendingOrder(owner, orderId);
    assert.equal(accepted.ok && accepted.already, false);
    assert.equal((await getOrder(orderId))?.status, "accepted");
    assert.equal(await onHand(productId), 9);

    const locked = await undoPaymentConfirmation(owner, orderId);
    assert.equal(locked.ok, false);
    if (!locked.ok) assert.match(locked.error, /still pending/);
    assert.equal((await getOrder(orderId))?.payment_status, "confirmed");

    const acceptAgain = await acceptPendingOrder(owner, orderId);
    assert.equal(acceptAgain.ok && acceptAgain.already, true);
    assert.equal(await onHand(productId), 9);

    const rejectedLate = await rejectPendingOrder(owner, orderId, "Too late");
    assert.equal(rejectedLate.ok, false);
    assert.equal(await onHand(productId), 9);
    assert.equal((await getOrder(orderId))?.status, "accepted");

    const cancelled = await setOrderStatus(orderId, "cancelled", owner);
    assert.equal(cancelled?.status, "cancelled");
    assert.equal(await onHand(productId), 10);
    await setOrderStatus(orderId, "cancelled", owner);
    assert.equal(await onHand(productId), 10);

    const closed = await confirmManualPayment(owner, orderId, "4.00");
    assert.equal(closed.ok, false);
    assert.equal((await getOrder(orderId))?.payment_status, "confirmed");
  });

  test("shoppers and drivers cannot accept, reject, confirm, or undo", async () => {
    const shopper = await ensurePerson("user:deny-shopper", "shopper", "Kojo Mensah");
    const driver = await ensurePerson("user:deny-driver", "driver", "Delivery Dan");
    const owner = await ensurePerson("user:deny-owner", "store_owner", "Ada Owner");
    const { productId, orderId } = await reserve("Palm Wine Drink", shopper.id, 1);
    assert.equal(await onHand(productId), 9);

    for (const actor of [shopper, driver]) {
      for (const attempt of [
        rejectPendingOrder(actor, orderId, "No"),
        acceptPendingOrder(actor, orderId),
        confirmManualPayment(actor, orderId, "5"),
        undoPaymentConfirmation(actor, orderId),
      ]) {
        const result = await attempt;
        assert.equal(result.ok, false);
        if (!result.ok) assert.equal(result.status, 403);
      }
    }

    const order = await getOrder(orderId);
    assert.equal(order?.status, "pending");
    assert.equal(order?.payment_status, "unpaid");
    assert.equal(order?.reject_reason, "");
    assert.equal(order?.payment_confirmed_by, null);
    assert.equal(await onHand(productId), 9);

    const confirmed = await confirmManualPayment(owner, orderId, "5.00");
    assert.equal(confirmed.ok, true);
    const undone = await undoPaymentConfirmation(driver, orderId);
    assert.equal(undone.ok, false);
    assert.equal((await getOrder(orderId))?.payment_status, "confirmed");
    assert.equal(await onHand(productId), 9);
  });
});

async function reserve(productName: string, shopperId: string, quantity: number) {
  const product = await productByName(productName);
  await sql("update products set stock = 10 where id = $1", [product.id]);
  await sql("delete from cart_items where shopper_id = $1", [shopperId]);
  const placedCart = await sql(
    `insert into cart_items (shopper_id, product_id, quantity)
     values ($1, $2, $3)`,
    [shopperId, product.id, quantity],
  );
  assert.ok(placedCart);
  const placed = await placeOrder({
    shopperId,
    fulfillmentType: "pickup",
    name: "Kojo Mensah",
    email: `${shopperId}@example.com`,
    phone: "207-555-0148",
    deliveryAddress: "",
    deliveryNotes: "",
  });
  return { productId: product.id, orderId: placed.orderId };
}

async function productByName(name: string) {
  const rows = await sql<{ id: number }>(
    "select id from products where name = $1",
    [name],
  );
  assert.ok(rows[0], `missing seeded product ${name}`);
  return rows[0];
}

async function onHand(productId: number) {
  const rows = await sql<{ stock: number }>(
    "select stock from products where id = $1",
    [productId],
  );
  return Number(rows[0]?.stock);
}

async function committed(orderId: number) {
  const rows = await sql<{ stock_committed: boolean | string }>(
    "select stock_committed from orders where id = $1",
    [orderId],
  );
  const value = rows[0]?.stock_committed;
  return value === true || value === "t" || value === "true";
}

async function noteCount(userId: string, body: string) {
  const rows = await sql<{ count: string }>(
    "select count(*)::text as count from notifications where user_id = $1 and body = $2",
    [userId, body],
  );
  return Number(rows[0]?.count ?? 0);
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
