import { withTransaction } from "./db";
import { recordStatusReached } from "./status-history";
import { stockIssueForLine } from "./stock";
import type { Store } from "./types";

export class CheckoutError extends Error {
  readonly status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "CheckoutError";
    this.status = status;
  }
}

export type PlaceOrderInput = {
  shopperId: string;
  fulfillmentType: "pickup" | "delivery";
  name: string;
  email: string;
  phone: string;
  deliveryAddress: string;
  deliveryNotes: string;
};

/**
 * Stock is reserved when the order is placed, not when the owner accepts it.
 * A pending order still holds the jars so two shoppers cannot buy the last one.
 * Cancelling or rejecting the order puts the units back once (see setOrderStatus).
 */
export async function placeOrder(
  input: PlaceOrderInput,
): Promise<{ orderId: number; totalCents: number }> {
  return withTransaction(async (run) => {
    const snapshot = await run<{ product_id: number; quantity: number }>(
      `select product_id, quantity
       from cart_items
       where shopper_id = $1
       order by product_id`,
      [input.shopperId],
    );
    if (snapshot.length === 0) {
      throw new CheckoutError("Your cart is empty", 400);
    }

    const productIds = snapshot.map((item) => item.product_id);
    const locked: Array<{
      id: number;
      name: string;
      price_cents: number;
      stock: number;
      active: boolean;
    }> = [];
    for (const productId of productIds) {
      const rows = await run<{
        id: number;
        name: string;
        price_cents: number;
        stock: number;
        active: boolean;
      }>(
        `select id, name, price_cents, stock, active
         from products
         where id = $1
         for update`,
        [productId],
      );
      if (rows[0]) locked.push(rows[0]);
    }

    const cart = await run<{ product_id: number; quantity: number }>(
      `select product_id, quantity
       from cart_items
       where shopper_id = $1
       order by product_id
       for update`,
      [input.shopperId],
    );
    const sameLines =
      cart.length === snapshot.length &&
      cart.every((item, index) => item.product_id === snapshot[index]?.product_id);
    if (!sameLines) {
      throw new CheckoutError("Your cart changed. Review it and try again.", 409);
    }

    const byId = new Map(locked.map((product) => [product.id, product]));
    const problems: string[] = [];
    const lines: Array<{
      productId: number;
      name: string;
      priceCents: number;
      quantity: number;
    }> = [];

    for (const item of cart) {
      const product = byId.get(item.product_id);
      const name = product?.name ?? "An item";
      const issue = stockIssueForLine(
        name,
        Number(item.quantity),
        product ? Number(product.stock) : 0,
        Boolean(product?.active),
      );
      if (issue || !product) {
        problems.push(issue ?? `${name} is no longer available`);
        continue;
      }
      lines.push({
        productId: product.id,
        name: product.name,
        priceCents: Number(product.price_cents),
        quantity: Number(item.quantity),
      });
    }

    if (problems.length > 0) {
      throw new CheckoutError(problems.join(". "), 409);
    }

    for (const line of lines) {
      const updated = await run<{ stock: number }>(
        `update products
         set stock = stock - $2, updated_at = now()
         where id = $1 and stock >= $2
         returning stock`,
        [line.productId, line.quantity],
      );
      if (!updated[0]) {
        throw new CheckoutError(`${line.name} is out of stock`, 409);
      }
    }

    const storeRows = await run<Store>("select * from store where id = 1");
    const deliveryFee =
      input.fulfillmentType === "delivery"
        ? Number(storeRows[0]?.delivery_fee_cents ?? 499)
        : 0;
    const subtotal = lines.reduce(
      (sum, line) => sum + line.priceCents * line.quantity,
      0,
    );
    const total = subtotal + deliveryFee;

    await run(
      "update profiles set name = $2, email = $3, phone = $4 where id = $1",
      [input.shopperId, input.name, input.email, input.phone],
    );

    const inserted = await run<{ id: number }>(
      `insert into orders (
        shopper_id, shopper_name, shopper_email, shopper_phone,
        fulfillment_type, status, payment_status,
        subtotal_cents, delivery_fee_cents, total_cents,
        delivery_address, delivery_notes, stock_committed
      ) values (
        $1,$2,$3,$4,$5,'pending','unpaid',$6,$7,$8,$9,$10,true
      ) returning id`,
      [
        input.shopperId,
        input.name,
        input.email,
        input.phone,
        input.fulfillmentType,
        subtotal,
        deliveryFee,
        total,
        input.deliveryAddress,
        input.deliveryNotes,
      ],
    );
    const orderId = Number(inserted[0]?.id);
    if (!Number.isInteger(orderId)) {
      throw new CheckoutError("Could not place order", 500);
    }
    await recordStatusReached(run, orderId, "pending");

    for (const line of lines) {
      await run(
        `insert into order_items (order_id, product_id, name, price_cents, quantity)
         values ($1, $2, $3, $4, $5)`,
        [orderId, line.productId, line.name, line.priceCents, line.quantity],
      );
    }

    for (const line of lines) {
      await run(
        "delete from cart_items where shopper_id = $1 and product_id = $2",
        [input.shopperId, line.productId],
      );
    }

    return { orderId, totalCents: total };
  });
}
