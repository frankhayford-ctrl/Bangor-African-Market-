import { withTransaction } from "./db";
import { applyOrderStatus, notify } from "./orders";
import type { Order, Profile } from "./types";

const REASON_MAX = 200;
/** $100,000.00. Larger numbers are refused so a phone or account number cannot be stored. */
const AMOUNT_MAX_CENTS = 10_000_000;

export type DecisionResult =
  | { ok: true; already: boolean }
  | { ok: false; status: number; error: string };

/**
 * Undo is allowed only while the order is still Pending.
 * Accepting it (or any later status) means the store advanced the order
 * because this payment was confirmed, so the confirmation stays.
 * A rejected order is closed: confirm and undo are refused so the record
 * does not change after the shopper was told the order is cancelled.
 * Confirming payment does not itself accept the order. Accept still
 * requires payment to be confirmed first.
 */
export const PAYMENT_UNDO_RULE =
  "Payment can be undone only while the order is still pending.";

function staffRefusal(actor: Profile): DecisionResult | null {
  if (actor.role === "store_owner" || actor.role === "admin") return null;
  return { ok: false, status: 403, error: "Forbidden for this role" };
}

function validOrderId(orderId: number): boolean {
  return Number.isInteger(orderId) && orderId > 0;
}

/** Optional note for the shopper. Blank is allowed. Not a payment handle. */
export function parseRejectReason(
  value: unknown,
): { ok: true; reason: string } | { ok: false; error: string } {
  if (value == null) return { ok: true, reason: "" };
  if (typeof value !== "string") {
    return { ok: false, error: "Reason must be short text" };
  }
  const reason = value.replace(/[\r\n\t]+/g, " ").replace(/ +/g, " ").trim();
  if (reason.length > REASON_MAX) {
    return {
      ok: false,
      error: `Keep the reason to ${REASON_MAX} characters or fewer`,
    };
  }
  return { ok: true, reason };
}

/**
 * Optional dollars the owner saw on Cash App or Zelle.
 * A blank value means they chose not to record it.
 * Only a plain non-negative number with up to two decimals is accepted.
 */
export function parseSeenAmount(
  value: unknown,
): { ok: true; cents: number | null } | { ok: false; error: string } {
  if (value == null || value === "") return { ok: true, cents: null };

  let text: string;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      return { ok: false, error: "Enter the amount as a number, like 18.50" };
    }
    text = Object.is(value, -0) ? "-0" : String(value);
  } else if (typeof value === "string") {
    text = value.trim();
  } else {
    return { ok: false, error: "Enter the amount as a number, like 18.50" };
  }

  if (!/^(0|[1-9]\d*)(\.\d{1,2})?$/.test(text)) {
    return { ok: false, error: "Enter the amount as a number, like 18.50" };
  }

  const [dollars, fraction = ""] = text.split(".");
  const cents = Number(dollars) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents) || cents > AMOUNT_MAX_CENTS) {
    return { ok: false, error: "That amount is too large" };
  }
  return { ok: true, cents };
}

export async function rejectPendingOrder(
  actor: Profile,
  orderId: number,
  reason: unknown,
): Promise<DecisionResult> {
  const denied = staffRefusal(actor);
  if (denied) return denied;
  if (!validOrderId(orderId)) {
    return { ok: false, status: 400, error: "Invalid order" };
  }
  const parsed = parseRejectReason(reason);
  if (!parsed.ok) return { ok: false, status: 400, error: parsed.error };

  const result = await applyOrderStatus(orderId, "cancelled", actor, {
    rejectReason: parsed.reason,
    onlyFrom: "pending",
  });
  if (!result.ok && result.error === "not_found") {
    return { ok: false, status: 404, error: "Order not found" };
  }
  if (!result.ok && result.error === "wrong_status") {
    return {
      ok: false,
      status: 400,
      error: "Only a pending order can be rejected",
    };
  }
  if (!result.ok) {
    return { ok: false, status: 400, error: "Could not reject this order" };
  }
  return { ok: true, already: !result.changed };
}

export async function acceptPendingOrder(
  actor: Profile,
  orderId: number,
): Promise<DecisionResult> {
  const denied = staffRefusal(actor);
  if (denied) return denied;
  if (!validOrderId(orderId)) {
    return { ok: false, status: 400, error: "Invalid order" };
  }

  const result = await applyOrderStatus(orderId, "accepted", actor, {
    onlyFrom: "pending",
    requireConfirmedPayment: true,
  });
  if (!result.ok && result.error === "not_found") {
    return { ok: false, status: 404, error: "Order not found" };
  }
  if (!result.ok && result.error === "payment_required") {
    return {
      ok: false,
      status: 400,
      error: "Confirm payment before progressing this order",
    };
  }
  if (!result.ok && result.error === "wrong_status") {
    if (result.status === "accepted") return { ok: true, already: true };
    return {
      ok: false,
      status: 400,
      error: `Cannot move from ${result.status} to accepted`,
    };
  }
  if (!result.ok) {
    return { ok: false, status: 400, error: "Could not accept this order" };
  }
  return { ok: true, already: !result.changed };
}

type PaymentRow = Pick<Order, "status" | "payment_status" | "shopper_id">;

export async function confirmManualPayment(
  actor: Profile,
  orderId: number,
  amount: unknown,
): Promise<DecisionResult> {
  const denied = staffRefusal(actor);
  if (denied) return denied;
  if (!validOrderId(orderId)) {
    return { ok: false, status: 400, error: "Invalid order" };
  }
  const parsed = parseSeenAmount(amount);
  if (!parsed.ok) return { ok: false, status: 400, error: parsed.error };

  const write = await withTransaction(async (run) => {
    const rows = await run<PaymentRow>(
      "select status, payment_status, shopper_id from orders where id = $1 for update",
      [orderId],
    );
    const current = rows[0];
    if (!current) return { kind: "missing" as const };
    if (current.status === "cancelled") return { kind: "closed" as const };
    if (current.payment_status === "confirmed") return { kind: "already" as const };
    await run(
      `update orders
       set payment_status = 'confirmed',
           payment_amount_cents = $2,
           payment_confirmed_by = $3,
           payment_confirmed_at = now(),
           updated_at = now()
       where id = $1`,
      [orderId, parsed.cents, actor.id],
    );
    return { kind: "confirmed" as const, shopperId: current.shopper_id };
  });

  if (write.kind === "missing") {
    return { ok: false, status: 404, error: "Order not found" };
  }
  if (write.kind === "closed") {
    return {
      ok: false,
      status: 400,
      error: "A rejected order cannot have payment confirmed",
    };
  }
  if (write.kind === "confirmed") {
    await notify(
      write.shopperId,
      `Order #${orderId}`,
      "Payment confirmed. The store is preparing your order.",
      `/orders/${orderId}`,
    );
  }
  return { ok: true, already: write.kind === "already" };
}

export async function undoPaymentConfirmation(
  actor: Profile,
  orderId: number,
): Promise<DecisionResult> {
  const denied = staffRefusal(actor);
  if (denied) return denied;
  if (!validOrderId(orderId)) {
    return { ok: false, status: 400, error: "Invalid order" };
  }

  const write = await withTransaction(async (run) => {
    const rows = await run<PaymentRow>(
      "select status, payment_status, shopper_id from orders where id = $1 for update",
      [orderId],
    );
    const current = rows[0];
    if (!current) return { kind: "missing" as const };
    if (current.payment_status !== "confirmed") return { kind: "already" as const };
    if (current.status !== "pending") return { kind: "locked" as const };
    await run(
      `update orders
       set payment_status = 'unpaid',
           payment_amount_cents = null,
           payment_confirmed_by = null,
           payment_confirmed_at = null,
           updated_at = now()
       where id = $1`,
      [orderId],
    );
    return { kind: "undone" as const, shopperId: current.shopper_id };
  });

  if (write.kind === "missing") {
    return { ok: false, status: 404, error: "Order not found" };
  }
  if (write.kind === "locked") {
    return { ok: false, status: 400, error: PAYMENT_UNDO_RULE };
  }
  if (write.kind === "undone") {
    await notify(
      write.shopperId,
      `Order #${orderId}`,
      "Payment is not confirmed yet.",
      `/orders/${orderId}`,
    );
  }
  return { ok: true, already: write.kind === "already" };
}
