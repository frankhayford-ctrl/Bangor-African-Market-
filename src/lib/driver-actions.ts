import { authorizeDriverClaim, authorizeDriverStatus } from "./driver-access";
import { claimDelivery, getOrder, notify, setOrderStatus } from "./orders";
import type { OrderStatus, Profile } from "./types";

function jsonOk(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { "cache-control": "private, no-store" },
  });
}

function jsonError(error: string, status: number) {
  return Response.json({ error }, { status });
}

export async function claimDriverJob(
  profile: Profile,
  body: unknown,
): Promise<Response> {
  const parsed = body as { orderId?: number; action?: string } | null;
  const orderId = Number(parsed?.orderId);
  if (!Number.isFinite(orderId) || parsed?.action !== "accept") {
    return jsonError("Invalid job action", 400);
  }

  const order = await getOrder(orderId);
  const decision = await authorizeDriverClaim(profile, order);
  if (!decision.ok) return jsonError(decision.error, decision.status);
  if (decision.already) return jsonOk({ ok: true, already: true });

  await claimDelivery(orderId, profile.id);
  const updated = await getOrder(orderId);
  if (!updated || updated.driver_id !== profile.id) {
    return jsonError("This job is no longer available", 409);
  }

  await notify(
    updated.shopper_id,
    `Order #${orderId}`,
    "A driver accepted your delivery and is on the way soon.",
    `/orders/${orderId}`,
  );
  return jsonOk({ ok: true });
}

export async function updateDriverJobStatus(
  profile: Profile,
  body: unknown,
): Promise<Response> {
  const parsed = body as { orderId?: number; status?: OrderStatus } | null;
  const orderId = Number(parsed?.orderId);
  const status = parsed?.status;
  if (!Number.isFinite(orderId) || !status) {
    return jsonError("Invalid request", 400);
  }

  const order = await getOrder(orderId);
  const decision = await authorizeDriverStatus(profile, order);
  if (!decision.ok) return jsonError(decision.error, decision.status);
  if (!order) return jsonError("Order not found", 404);

  if (
    status === "out_for_delivery" &&
    order.status !== "ready" &&
    order.status !== "out_for_delivery"
  ) {
    return jsonError("Order is not ready for pickup from store", 400);
  }
  if (status === "delivered" && order.status !== "out_for_delivery") {
    return jsonError("Mark out for delivery before completing", 400);
  }

  await setOrderStatus(orderId, status, profile);
  return jsonOk({ ok: true });
}
