import { sql } from "./db";
import { getOrder, getOrderItems } from "./orders";
import type {
  FulfillmentType,
  Order,
  OrderItem,
  OrderStatus,
  PaymentStatus,
  Profile,
  Role,
} from "./types";

export type DriverJobSnapshot = {
  fulfillment_type: FulfillmentType;
  status: OrderStatus;
  payment_status: PaymentStatus;
  driver_id: string | null;
};

export type DriverJobAudience = "staff" | "driver" | "other";

/**
 * A job a driver may claim: paid, ready, delivery, and not yet assigned.
 * The driver board lists the same set.
 */
export function isOpenDeliveryJob(order: DriverJobSnapshot): boolean {
  return (
    order.fulfillment_type === "delivery" &&
    order.status === "ready" &&
    order.payment_status === "confirmed" &&
    (order.driver_id == null || order.driver_id === "")
  );
}

export function driverJobAudience(role: Role): DriverJobAudience {
  if (role === "admin" || role === "store_owner") return "staff";
  if (role === "driver") return "driver";
  return "other";
}

export type DriverJobLevel = "full" | "claim" | "hidden";

/**
 * Staff see every delivery. A driver sees their own jobs in full, and only a
 * short preview of jobs they are allowed to claim. Anything else is hidden.
 */
export function driverJobAccess(input: {
  audience: DriverJobAudience;
  viewerId: string;
  order: DriverJobSnapshot | null;
}): DriverJobLevel {
  const order = input.order;
  if (!order || order.fulfillment_type !== "delivery") return "hidden";
  if (input.audience === "staff") return "full";
  if (input.audience !== "driver") return "hidden";
  if (order.driver_id === input.viewerId) return "full";
  if (isOpenDeliveryJob(order)) return "claim";
  return "hidden";
}

export function isActiveFlag(value: unknown): boolean {
  return value === true || value === "t" || value === "true" || value === 1;
}

export async function isActiveDriver(profileId: string): Promise<boolean> {
  const rows = await sql<{ active: unknown }>(
    "select active from drivers where profile_id = $1",
    [profileId],
  );
  return isActiveFlag(rows[0]?.active);
}

export type DriverClaimPreview = {
  id: number;
  status: OrderStatus;
  updatedAt: string;
  totalCents: number;
  deliveryAddress: string;
  itemCount: number;
};

export type DriverJobView =
  | { access: "blocked" }
  | { access: "hidden" }
  | { access: "claim"; job: DriverClaimPreview }
  | { access: "full"; order: Order; items: OrderItem[] };

function toIso(value: unknown): string {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? "" : value.toISOString();
  }
  if (value == null || value === "") return "";
  const parsed = new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? "" : parsed.toISOString();
}

export function claimPreview(order: Order, itemCount: number): DriverClaimPreview {
  return {
    id: Number(order.id),
    status: order.status,
    updatedAt: toIso(order.updated_at),
    totalCents: Number(order.total_cents),
    deliveryAddress: order.delivery_address,
    itemCount,
  };
}

/**
 * What the driver job page may render for this person.
 * A deactivated driver gets no order fields. A claim preview has no customer
 * name, phone, email, notes, or line items.
 */
export async function loadDriverJob(
  profile: Profile,
  orderId: number,
): Promise<DriverJobView> {
  if (profile.role === "driver" && !(await isActiveDriver(profile.id))) {
    return { access: "blocked" };
  }

  const order = await getOrder(orderId);
  const level = driverJobAccess({
    audience: driverJobAudience(profile.role),
    viewerId: profile.id,
    order,
  });
  if (level === "hidden" || !order) return { access: "hidden" };
  if (level === "claim") {
    const rows = await sql<{ count: string }>(
      "select coalesce(sum(quantity), 0)::text as count from order_items where order_id = $1",
      [orderId],
    );
    return {
      access: "claim",
      job: claimPreview(order, Number(rows[0]?.count ?? 0)),
    };
  }
  return { access: "full", order, items: await getOrderItems(orderId) };
}

export type CustomerOrderAccess = "allow" | "deny" | "hidden";

/**
 * Shoppers see their own orders. Store owners and admins see every order.
 * A driver sees an order only when it is assigned to them and they are active.
 * Other driver lookups are hidden so the id cannot be probed.
 */
export async function customerOrderAccess(
  profile: Profile,
  order: { shopper_id: string; driver_id: string | null },
): Promise<CustomerOrderAccess> {
  if (order.shopper_id === profile.id) return "allow";
  if (profile.role === "admin" || profile.role === "store_owner") return "allow";
  if (profile.role !== "driver") return "deny";
  if (order.driver_id === profile.id && (await isActiveDriver(profile.id))) {
    return "allow";
  }
  return "hidden";
}

export type DriverActionDecision =
  | { ok: true; already?: boolean }
  | { ok: false; status: 400 | 403 | 404 | 409; error: string };

async function driverGate(
  profile: Profile,
): Promise<DriverActionDecision | null> {
  if (profile.role === "admin") return null;
  if (profile.role !== "driver") {
    return { ok: false, status: 403, error: "Forbidden for this role" };
  }
  if (!(await isActiveDriver(profile.id))) {
    return { ok: false, status: 403, error: "Driver account is deactivated" };
  }
  return null;
}

export async function authorizeDriverClaim(
  profile: Profile,
  order: Order | null,
): Promise<DriverActionDecision> {
  const gated = await driverGate(profile);
  if (gated) return gated;

  if (!order) return { ok: false, status: 404, error: "Order not found" };

  if (profile.role === "admin") {
    if (order.fulfillment_type !== "delivery") {
      return { ok: false, status: 400, error: "Not a delivery order" };
    }
    if (order.status !== "ready" && order.status !== "out_for_delivery") {
      return {
        ok: false,
        status: 400,
        error: "Order is not available for delivery",
      };
    }
    if (order.driver_id && order.driver_id !== profile.id) {
      return {
        ok: false,
        status: 409,
        error: "Another driver already claimed this job",
      };
    }
    if (order.driver_id === profile.id) return { ok: true, already: true };
    return { ok: true };
  }

  if (order.driver_id === profile.id && order.fulfillment_type === "delivery") {
    return { ok: true, already: true };
  }
  if (
    driverJobAccess({
      audience: "driver",
      viewerId: profile.id,
      order,
    }) !== "claim"
  ) {
    return { ok: false, status: 404, error: "Order not found" };
  }
  return { ok: true };
}

export async function authorizeDriverStatus(
  profile: Profile,
  order: Order | null,
): Promise<DriverActionDecision> {
  const gated = await driverGate(profile);
  if (gated) return gated;
  if (!order) return { ok: false, status: 404, error: "Order not found" };
  if (profile.role === "admin") return { ok: true };

  if (
    driverJobAccess({
      audience: "driver",
      viewerId: profile.id,
      order,
    }) !== "full"
  ) {
    return { ok: false, status: 404, error: "Order not found" };
  }
  return { ok: true };
}
