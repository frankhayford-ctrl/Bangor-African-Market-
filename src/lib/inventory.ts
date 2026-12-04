import type { QueryFn } from "./db";
import { sql, withTransaction } from "./db";
import {
  nextStock,
  parseStockAdjustment,
  type ParsedStockAdjustment,
} from "./stock";

export type StockAdjustmentResult =
  | { ok: true; stock: number; replayed: boolean }
  | { ok: false; error: string; status: number };

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "23505"
  );
}

async function applyAdjustment(
  run: QueryFn,
  parsed: ParsedStockAdjustment,
): Promise<StockAdjustmentResult> {
  const products = await run<{ id: number; stock: number }>(
    "select id, stock from products where id = $1 for update",
    [parsed.productId],
  );
  const product = products[0];
  if (!product) {
    return { ok: false, error: "Product not found", status: 404 };
  }

  const prior = await run<{ stock_after: number }>(
    "select stock_after from inventory_adjustments where client_request_id = $1",
    [parsed.requestId],
  );
  if (prior[0]) {
    return { ok: true, stock: Number(prior[0].stock_after), replayed: true };
  }

  const next = nextStock(Number(product.stock), parsed.action, parsed.quantity);
  if (!next.ok) {
    return { ok: false, error: next.error, status: 400 };
  }

  const updated = await run<{ stock: number }>(
    `update products
     set stock = $2, updated_at = now()
     where id = $1 and stock = $3
     returning stock`,
    [product.id, next.stock, Number(product.stock)],
  );
  if (!updated[0]) {
    return {
      ok: false,
      error: "Stock changed while saving. Refresh and try again.",
      status: 409,
    };
  }

  await run(
    `insert into inventory_adjustments
      (client_request_id, product_id, action, quantity, stock_before, stock_after)
     values ($1, $2, $3, $4, $5, $6)`,
    [
      parsed.requestId,
      product.id,
      parsed.action,
      parsed.quantity,
      Number(product.stock),
      next.stock,
    ],
  );

  return { ok: true, stock: Number(updated[0].stock), replayed: false };
}

export async function adjustProductStock(input: {
  productId: unknown;
  action: unknown;
  quantity: unknown;
  requestId: unknown;
}): Promise<StockAdjustmentResult> {
  const parsed = parseStockAdjustment(input);
  if (!parsed.ok) return { ok: false, error: parsed.error, status: 400 };

  try {
    return await withTransaction((run) => applyAdjustment(run, parsed.value));
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const rows = await sql<{ stock_after: number }>(
      "select stock_after from inventory_adjustments where client_request_id = $1",
      [parsed.value.requestId],
    );
    if (!rows[0]) throw error;
    return { ok: true, stock: Number(rows[0].stock_after), replayed: true };
  }
}
