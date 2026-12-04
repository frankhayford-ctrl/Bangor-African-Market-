import { statusLabel } from "./format";
import type {
  FulfillmentType,
  OrderStatus,
  PaymentStatus,
} from "./types";

/**
 * Step list for one order.
 *
 * Pickup and delivery share Pending → Accepted → Ready, then branch.
 * Cancelled is not a step on that path. Rejected orders stay `cancelled`
 * and the tracker draws them as stopped, with the shopper-facing reason
 * when one was saved.
 *
 * Times: orders only store `created_at` (placed, which is when Pending
 * started) and `updated_at` (the last write). There is no per-step history,
 * so earlier steps besides Pending have no time. `updated_at` is shown on
 * the current step only after the order leaves Pending, because confirming
 * payment also rewrites `updated_at` while the order is still Pending.
 * A later non-status write (a driver claim on an order already out for
 * delivery) can move `updated_at` without a new status. No extra table
 * was added for that.
 */

const PICKUP_FLOW = [
  "pending",
  "accepted",
  "ready",
  "ready_for_pickup",
  "picked_up",
] as const satisfies readonly OrderStatus[];

const DELIVERY_FLOW = [
  "pending",
  "accepted",
  "ready",
  "out_for_delivery",
  "delivered",
] as const satisfies readonly OrderStatus[];

const ORDER_STATUSES = [
  "pending",
  "accepted",
  "ready",
  "ready_for_pickup",
  "out_for_delivery",
  "delivered",
  "picked_up",
  "cancelled",
] as const satisfies readonly OrderStatus[];

export type TrackerStepState = "complete" | "current" | "upcoming";

export type TrackerStep = {
  status: OrderStatus;
  label: string;
  state: TrackerStepState;
  reachedAt: string | null;
};

export type OrderTrackerModel = {
  fulfillment: FulfillmentType;
  cancelled: boolean;
  /** Shopper-facing sentence when stopped. The saved reason, or a short fallback. */
  cancelledDetail: string | null;
  cancelledAt: string | null;
  steps: TrackerStep[];
};

export type OrderProgressSnapshot = {
  id: number;
  status: OrderStatus;
  fulfillmentType: FulfillmentType;
  paymentStatus: PaymentStatus;
  rejectReason: string;
  createdAt: string;
  updatedAt: string;
};

const CANCELLED_FALLBACK = "The store did not accept this order.";

export function fulfillmentSteps(fulfillment: FulfillmentType): OrderStatus[] {
  return fulfillment === "pickup" ? [...PICKUP_FLOW] : [...DELIVERY_FLOW];
}

export function buildOrderTracker(input: {
  status: OrderStatus;
  fulfillment: FulfillmentType;
  createdAt?: string | null;
  updatedAt?: string | null;
  rejectReason?: string | null;
}): OrderTrackerModel {
  const cancelled = input.status === "cancelled";
  const steps = fulfillmentSteps(input.fulfillment);
  const currentIndex = cancelled ? -1 : steps.indexOf(input.status);
  const createdAt = presentTime(input.createdAt);
  const updatedAt = presentTime(input.updatedAt);
  const reason = (input.rejectReason ?? "").trim();

  return {
    fulfillment: input.fulfillment,
    cancelled,
    cancelledDetail: cancelled ? reason || CANCELLED_FALLBACK : null,
    cancelledAt: cancelled ? updatedAt : null,
    steps: steps.map((status, index) => {
      let state: TrackerStepState = "upcoming";
      if (currentIndex !== -1) {
        if (index < currentIndex) state = "complete";
        else if (index === currentIndex) state = "current";
      }

      let reachedAt: string | null = null;
      if (state === "complete" && status === "pending") reachedAt = createdAt;
      if (state === "current") {
        reachedAt = status === "pending" ? createdAt : updatedAt;
      }

      return {
        status,
        label: statusLabel(status),
        state,
        reachedAt,
      };
    }),
  };
}

export function orderProgressSnapshot(order: {
  id: number | string;
  status: OrderStatus;
  fulfillment_type: FulfillmentType;
  payment_status: PaymentStatus;
  reject_reason?: string | null;
  created_at: unknown;
  updated_at: unknown;
}): OrderProgressSnapshot {
  return {
    id: Number(order.id),
    status: order.status,
    fulfillmentType: order.fulfillment_type,
    paymentStatus: order.payment_status,
    rejectReason: (order.reject_reason ?? "").trim(),
    createdAt: toIso(order.created_at),
    updatedAt: toIso(order.updated_at),
  };
}

export function trackerForOrder(
  order: Parameters<typeof orderProgressSnapshot>[0],
): OrderTrackerModel {
  const snapshot = orderProgressSnapshot(order);
  return buildOrderTracker({
    status: snapshot.status,
    fulfillment: snapshot.fulfillmentType,
    createdAt: snapshot.createdAt,
    updatedAt: snapshot.updatedAt,
    rejectReason: snapshot.rejectReason,
  });
}

export function isOrderProgressSnapshot(
  value: unknown,
): value is OrderProgressSnapshot {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return (
    typeof row.id === "number" &&
    Number.isInteger(row.id) &&
    row.id > 0 &&
    isOrderStatus(row.status) &&
    (row.fulfillmentType === "pickup" || row.fulfillmentType === "delivery") &&
    (row.paymentStatus === "unpaid" || row.paymentStatus === "confirmed") &&
    typeof row.rejectReason === "string" &&
    typeof row.createdAt === "string" &&
    typeof row.updatedAt === "string"
  );
}

function isOrderStatus(value: unknown): value is OrderStatus {
  return (
    typeof value === "string" &&
    (ORDER_STATUSES as readonly string[]).includes(value)
  );
}

function presentTime(value: string | null | undefined): string | null {
  if (!value) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

function toIso(value: unknown): string {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? "" : value.toISOString();
  }
  if (value == null || value === "") return "";
  const parsed = new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? "" : parsed.toISOString();
}
