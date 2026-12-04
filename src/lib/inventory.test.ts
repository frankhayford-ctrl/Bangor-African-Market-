import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { before, describe, test } from "node:test";
import { addCartItem, setCartQuantity } from "./cart";
import { CheckoutError, placeOrder } from "./checkout";
import { sql } from "./db";
import { adjustProductStock } from "./inventory";
import { setOrderStatus } from "./orders";
import type { Profile } from "./types";

before(async () => {
  await sql("select 1 as ok");
});

describe("stock on the shelf", { concurrency: 1 }, () => {
  test("add, set, and remove stay whole and idempotent", async () => {
    const product = await productByName("Red Palm Oil");
    const set = await adjustProductStock({
      productId: product.id,
      action: "set",
      quantity: 10,
      requestId: randomUUID(),
    });
    assert.equal(set.ok && set.stock, 10);

    const requestId = randomUUID();
    const added = await adjustProductStock({
      productId: product.id,
      action: "add",
      quantity: 4,
      requestId,
    });
    assert.equal(added.ok && added.replayed, false);
    assert.equal(added.ok && added.stock, 14);

    const replay = await adjustProductStock({
      productId: product.id,
      action: "add",
      quantity: 4,
      requestId,
    });
    assert.equal(replay.ok && replay.replayed, true);
    assert.equal(await onHand(product.id), 14);

    const removed = await adjustProductStock({
      productId: product.id,
      action: "remove",
      quantity: 20,
      requestId: randomUUID(),
    });
    assert.equal(removed.ok, false);
    if (!removed.ok) {
      assert.match(removed.error, /Not enough stock/);
    }
    assert.equal(await onHand(product.id), 14);

    const fraction = await adjustProductStock({
      productId: product.id,
      action: "set",
      quantity: 2.5,
      requestId: randomUUID(),
    });
    assert.equal(fraction.ok, false);
    assert.equal(await onHand(product.id), 14);
  });

  test("the database rejects negative stock", async () => {
    const product = await productByName("Egusi Seeds");
    await assert.rejects(() =>
      sql("update products set stock = -1 where id = $1", [product.id]),
    );
    assert.ok((await onHand(product.id)) >= 0);
  });

  test("cart and checkout cannot take more than is on hand", async () => {
    const product = await productByName("Plantains (bunch)");
    const set = await adjustProductStock({
      productId: product.id,
      action: "set",
      quantity: 1,
      requestId: randomUUID(),
    });
    assert.equal(set.ok, true);

    const shopper = await ensureShopper("user:stock-plantain");
    await sql("delete from cart_items where shopper_id = $1", [shopper]);

    const first = await addCartItem(shopper, product.id, 1);
    assert.equal(first.ok, true);
    const second = await addCartItem(shopper, product.id, 1);
    assert.equal(second.ok, false);
    if (!second.ok) assert.match(second.error, /only 1 available|out of stock/i);

    const bumped = await setCartQuantity(shopper, product.id, 3);
    assert.equal(bumped.ok, false);
    assert.equal(await onHand(product.id), 1);

    const placed = await placeOrder({
      shopperId: shopper,
      fulfillmentType: "pickup",
      name: "Ama Mensah",
      email: "ama@example.com",
      phone: "207-555-0100",
      deliveryAddress: "",
      deliveryNotes: "",
    });
    assert.equal(placed.totalCents > 0, true);
    assert.equal(await onHand(product.id), 0);

    const cart = await sql<{ quantity: number }>(
      "select quantity from cart_items where shopper_id = $1 and product_id = $2",
      [shopper, product.id],
    );
    assert.equal(cart.length, 0);

    const again = await addCartItem(shopper, product.id, 1);
    assert.equal(again.ok, false);
    if (!again.ok) assert.match(again.error, /out of stock/i);
  });

  test("a stale cart is refused and a cancel puts units back", async () => {
    const product = await productByName("Fufu Flour");
    const shopper = await ensureShopper("user:stock-fufu");
    await sql("delete from cart_items where shopper_id = $1", [shopper]);
    await adjustProductStock({
      productId: product.id,
      action: "set",
      quantity: 2,
      requestId: randomUUID(),
    });
    await sql(
      `insert into cart_items (shopper_id, product_id, quantity)
       values ($1, $2, 2)`,
      [shopper, product.id],
    );
    await sql("update products set stock = 1 where id = $1", [product.id]);

    await assert.rejects(
      () =>
        placeOrder({
          shopperId: shopper,
          fulfillmentType: "pickup",
          name: "Kwame Boateng",
          email: "kwame@example.com",
          phone: "207-555-0199",
          deliveryAddress: "",
          deliveryNotes: "",
        }),
      (error: unknown) => {
        assert.ok(error instanceof CheckoutError);
        assert.equal(error.status, 409);
        assert.match(error.message, /only 1 available/);
        return true;
      },
    );
    assert.equal(await onHand(product.id), 1);

    await sql(
      "update cart_items set quantity = 1 where shopper_id = $1 and product_id = $2",
      [shopper, product.id],
    );
    const placed = await placeOrder({
      shopperId: shopper,
      fulfillmentType: "delivery",
      name: "Kwame Boateng",
      email: "kwame@example.com",
      phone: "207-555-0199",
      deliveryAddress: "10 Harlow St, Bangor ME",
      deliveryNotes: "",
    });
    assert.equal(await onHand(product.id), 0);

    const actor: Profile = {
      id: shopper,
      email: "kwame@example.com",
      name: "Kwame Boateng",
      phone: "207-555-0199",
      role: "store_owner",
      created_at: new Date().toISOString(),
    };
    const cancelled = await setOrderStatus(placed.orderId, "cancelled", actor);
    assert.equal(cancelled?.status, "cancelled");
    assert.equal(await onHand(product.id), 1);

    await setOrderStatus(placed.orderId, "cancelled", actor);
    assert.equal(await onHand(product.id), 1);
  });
});

async function productByName(name: string) {
  const rows = await sql<{ id: number; stock: number }>(
    "select id, stock from products where name = $1",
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

async function ensureShopper(id: string) {
  await sql(
    `insert into profiles (id, email, name, role)
     values ($1, $2, $3, 'shopper')
     on conflict (id) do nothing`,
    [id, `${id}@example.com`, "Stock Tester"],
  );
  return id;
}
