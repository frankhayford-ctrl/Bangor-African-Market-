import { statusLabel } from "./format";
import type { StatusReachedAt } from "./status-history";
import type {
  FulfillmentType,
  OrderStatus,
  PaymentStatus,
} from "./types";

/**
 * Step list for one order.
 *
 * Pickup and delivery share Pending → Accepted → Ready, then branch.
 * Cancelled is not a step on that path. A stopped order shows the reason
 * when one was saved. With no reason, a reject from Pending says the store
 * did not accept it. A cancel after Accepted says the store cancelled it
 * after accepting it.
 *
 * Times come from order_status_events. A step with no row has no time.
 * Older orders are backfilled with Pending only.
 */

export const CANCELLED_WITHOUT_ACCEPT = "The store did not accept this order.";
export const CANCELLED_AFTER_ACCEPT =
  "The store cancelled this order after accepting it.";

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
  events: StatusReachedAt;
};

export function fulfillmentSteps(fulfillment: FulfillmentType): OrderStatus[] {
  return fulfillment === "pickup" ? [...PICKUP_FLOW] : [...DELIVERY_FLOW];
}

export function buildOrderTracker(input: {
  status: OrderStatus;
  fulfillment: FulfillmentType;
  rejectReason?: string | null;
  events?: StatusReachedAt | null;
}): OrderTrackerModel {
  const cancelled = input.status === "cancelled";
  const steps = fulfillmentSteps(input.fulfillment);
  const currentIndex = cancelled ? -1 : steps.indexOf(input.status);
  const events = cleanEvents(input.events);
  const reason = (input.rejectReason ?? "").trim();
  const accepted = events.accepted != null;

  let cancelledDetail: string | null = null;
  if (cancelled) {
    if (reason) cancelledDetail = reason;
    else if (accepted) cancelledDetail = CANCELLED_AFTER_ACCEPT;
    else cancelledDetail = CANCELLED_WITHOUT_ACCEPT;
  }

  return {
    fulfillment: input.fulfillment,
    cancelled,
    cancelledDetail,
    cancelledAt: cancelled ? (events.cancelled ?? null) : null,
    steps: steps.map((status, index) => {
      let state: TrackerStepState = "upcoming";
      if (cancelled) {
        if (events[status]) state = "complete";
      } else if (currentIndex !== -1) {
        if (index < currentIndex) state = "complete";
        else if (index === currentIndex) state = "current";
      }

      return {
        status,
        label: statusLabel(status),
        state,
        reachedAt: state === "upcoming" ? null : (events[status] ?? null),
      };
    }),
  };
}

export function orderProgressSnapshot(
  order: {
    id: number | string;
    status: OrderStatus;
    fulfillment_type: FulfillmentType;
    payment_status: PaymentStatus;
    reject_reason?: string | null;
    created_at: unknown;
    updated_at: unknown;
  },
  events: StatusReachedAt = {},
): OrderProgressSnapshot {
  return {
    id: Number(order.id),
    status: order.status,
    fulfillmentType: order.fulfillment_type,
    paymentStatus: order.payment_status,
    rejectReason: (order.reject_reason ?? "").trim(),
    createdAt: toIso(order.created_at),
    updatedAt: toIso(order.updated_at),
    events: cleanEvents(events),
  };
}

export function trackerForOrder(
  order: Parameters<typeof orderProgressSnapshot>[0],
  events: StatusReachedAt = {},
): OrderTrackerModel {
  const snapshot = orderProgressSnapshot(order, events);
  return buildOrderTracker({
    status: snapshot.status,
    fulfillment: snapshot.fulfillmentType,
    rejectReason: snapshot.rejectReason,
    events: snapshot.events,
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
    typeof row.updatedAt === "string" &&
    isReachedAt(row.events)
  );
}

function isReachedAt(value: unknown): value is StatusReachedAt {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return Object.entries(value).every(
    ([status, time]) => isOrderStatus(status) && typeof time === "string",
  );
}

function cleanEvents(events: StatusReachedAt | null | undefined): StatusReachedAt {
  const cleaned: StatusReachedAt = {};
  if (!events) return cleaned;
  for (const status of ORDER_STATUSES) {
    const iso = presentTime(events[status]);
    if (iso) cleaned[status] = iso;
  }
  return cleaned;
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
