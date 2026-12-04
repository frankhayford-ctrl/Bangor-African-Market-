import { sql, withTransaction } from "./db";
import { MAX_STOCK, parseWholeUnits, stockIssueForLine } from "./stock";

export type CartMutation =
  | { ok: true }
  | { ok: false; error: string; status: number };

export async function addCartItem(
  shopperId: string,
  productId: number,
  quantity: number,
): Promise<CartMutation> {
  if (!Number.isInteger(productId) || productId < 1) {
    return { ok: false, error: "Invalid product", status: 400 };
  }
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_STOCK) {
    return { ok: false, error: "Quantity must be a whole number of units", status: 400 };
  }

  return withTransaction(async (run) => {
    const products = await run<{
      id: number;
      name: string;
      active: boolean;
      stock: number;
    }>("select id, name, active, stock from products where id = $1 for update", [
      productId,
    ]);
    const product = products[0];
    if (!product?.active) {
      return { ok: false, error: "Product unavailable", status: 404 };
    }

    const existing = await run<{ quantity: number }>(
      `select quantity from cart_items
       where shopper_id = $1 and product_id = $2
       for update`,
      [shopperId, productId],
    );
    const next = Number(existing[0]?.quantity ?? 0) + quantity;
    const issue = stockIssueForLine(
      product.name,
      next,
      Number(product.stock),
      true,
    );
    if (issue) {
      return { ok: false, error: issue, status: 409 };
    }

    await run(
      `insert into cart_items (shopper_id, product_id, quantity)
       values ($1, $2, $3)
       on conflict (shopper_id, product_id)
       do update set quantity = excluded.quantity`,
      [shopperId, productId, next],
    );
    return { ok: true };
  });
}

export async function setCartQuantity(
  shopperId: string,
  productId: number,
  quantity: number,
): Promise<CartMutation> {
  if (!Number.isInteger(productId) || productId < 1) {
    return { ok: false, error: "Invalid product", status: 400 };
  }
  if (!Number.isInteger(quantity) || quantity > MAX_STOCK) {
    return { ok: false, error: "Quantity must be a whole number", status: 400 };
  }

  if (quantity <= 0) {
    await sql(
      "delete from cart_items where shopper_id = $1 and product_id = $2",
      [shopperId, productId],
    );
    return { ok: true };
  }

  return withTransaction(async (run) => {
    const products = await run<{
      name: string;
      active: boolean;
      stock: number;
    }>("select name, active, stock from products where id = $1 for update", [
      productId,
    ]);
    const product = products[0];
    if (!product?.active) {
      return { ok: false, error: "Product unavailable", status: 404 };
    }
    const issue = stockIssueForLine(
      product.name,
      quantity,
      Number(product.stock),
      true,
    );
    if (issue) return { ok: false, error: issue, status: 409 };

    const updated = await run<{ id: number }>(
      `update cart_items set quantity = $3
       where shopper_id = $1 and product_id = $2
       returning id`,
      [shopperId, productId, quantity],
    );
    if (!updated[0]) {
      return { ok: false, error: "That item is not in your cart", status: 404 };
    }
    return { ok: true };
  });
}

export function readAddQuantity(value: unknown): number | null {
  const parsed = parseWholeUnits(value ?? 1);
  if (parsed == null || parsed < 1) return null;
  return parsed;
}
