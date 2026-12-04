export const MAX_STOCK = 100_000;

export type StockAction = "add" | "remove" | "set";

const REQUEST_ID = /^[A-Za-z0-9_-]{8,80}$/;

export type ParsedStockAdjustment = {
  productId: number;
  action: StockAction;
  quantity: number;
  requestId: string;
};

/** A non-negative whole number, or null when the value is not one. */
export function parseWholeUnits(value: unknown): number | null {
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value) || value < 0) return null;
    return value;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!/^(0|[1-9]\d*)$/.test(trimmed)) return null;
    const parsed = Number(trimmed);
    if (!Number.isSafeInteger(parsed)) return null;
    return parsed;
  }
  return null;
}

export function parseStockAdjustment(input: {
  productId: unknown;
  action: unknown;
  quantity: unknown;
  requestId: unknown;
}): { ok: true; value: ParsedStockAdjustment } | { ok: false; error: string } {
  const productId = parseWholeUnits(input.productId);
  if (productId == null || productId < 1) {
    return { ok: false, error: "Invalid product" };
  }

  if (input.action !== "add" && input.action !== "remove" && input.action !== "set") {
    return { ok: false, error: "Choose add, remove, or set" };
  }

  const quantity = parseWholeUnits(input.quantity);
  if (quantity == null) {
    return { ok: false, error: "Enter a whole number of units (0 or more)" };
  }
  if ((input.action === "add" || input.action === "remove") && quantity < 1) {
    return { ok: false, error: "Enter how many units to add or remove (at least 1)" };
  }
  if (quantity > MAX_STOCK) {
    return { ok: false, error: `Quantity cannot exceed ${MAX_STOCK.toLocaleString("en-US")}` };
  }

  if (typeof input.requestId !== "string" || !REQUEST_ID.test(input.requestId)) {
    return { ok: false, error: "Missing adjustment id" };
  }

  return {
    ok: true,
    value: {
      productId,
      action: input.action,
      quantity,
      requestId: input.requestId,
    },
  };
}

export function nextStock(
  current: number,
  action: StockAction,
  quantity: number,
): { ok: true; stock: number } | { ok: false; error: string } {
  const onHand = Number(current);
  if (!Number.isSafeInteger(onHand) || onHand < 0) {
    return { ok: false, error: "Current stock is invalid" };
  }

  const stock =
    action === "add"
      ? onHand + quantity
      : action === "remove"
        ? onHand - quantity
        : quantity;

  if (!Number.isSafeInteger(stock) || stock < 0) {
    return {
      ok: false,
      error:
        action === "remove"
          ? "Not enough stock to remove that many"
          : "Stock cannot be negative",
    };
  }
  if (stock > MAX_STOCK) {
    return {
      ok: false,
      error: `Stock cannot exceed ${MAX_STOCK.toLocaleString("en-US")}`,
    };
  }
  return { ok: true, stock };
}

/** Shopper-facing reason a cart line cannot be ordered, or null when it can. */
export function stockIssueForLine(
  name: string,
  quantity: number,
  stock: number,
  active: boolean,
): string | null {
  if (!active) return `${name} is no longer available`;
  const onHand = Number(stock);
  if (!Number.isFinite(onHand) || onHand <= 0) return `${name} is out of stock`;
  if (quantity > onHand) return `${name}: only ${onHand} available`;
  return null;
}
