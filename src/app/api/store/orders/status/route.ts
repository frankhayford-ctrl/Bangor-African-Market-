import { acceptPendingOrder } from "@/lib/decisions";
import { allowedNextStatuses, getOrder, setOrderStatus } from "@/lib/orders";
import type { OrderStatus } from "@/lib/types";
import { jsonOk, requireRole } from "../../../_helpers";

export async function POST(request: Request) {
  const auth = await requireRole(request, ["store_owner", "admin"]);
  if (auth instanceof Response) return auth;

  const body = (await request.json().catch(() => null)) as
    | { orderId?: number; status?: OrderStatus }
    | null;
  const orderId = Number(body?.orderId);
  const status = body?.status;
  if (!Number.isFinite(orderId) || !status) {
    return Response.json({ error: "Invalid request" }, { status: 400 });
  }

  const order = await getOrder(orderId);
  if (!order) return Response.json({ error: "Order not found" }, { status: 404 });

  if (order.status === status) {
    return jsonOk({ ok: true, already: true });
  }

  if (status === "accepted") {
    const result = await acceptPendingOrder(auth.profile, orderId);
    if (!result.ok) {
      return Response.json({ error: result.error }, { status: result.status });
    }
    return jsonOk({ ok: true, already: result.already });
  }

  const allowed = allowedNextStatuses(order.status, order.fulfillment_type);
  if (!allowed.includes(status)) {
    return Response.json(
      { error: `Cannot move from ${order.status} to ${status}` },
      { status: 400 },
    );
  }

  if (order.payment_status !== "confirmed" && status !== "cancelled") {
    return Response.json(
      { error: "Confirm payment before progressing this order" },
      { status: 400 },
    );
  }

  await setOrderStatus(orderId, status, auth.profile);
  return jsonOk({ ok: true });
}
