import { getOrder, setOrderStatus } from "@/lib/orders";
import type { OrderStatus } from "@/lib/types";
import { jsonOk, requireRole } from "../../../_helpers";

export async function POST(request: Request) {
  const auth = await requireRole(request, ["driver", "admin"]);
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
  if (order.driver_id !== auth.profile.id && auth.profile.role !== "admin") {
    return Response.json({ error: "This job is not assigned to you" }, { status: 403 });
  }

  if (status === "out_for_delivery" && order.status !== "ready" && order.status !== "out_for_delivery") {
    return Response.json({ error: "Order is not ready for pickup from store" }, { status: 400 });
  }
  if (status === "delivered" && order.status !== "out_for_delivery") {
    return Response.json({ error: "Mark out for delivery before completing" }, { status: 400 });
  }

  await setOrderStatus(orderId, status, auth.profile);
  return jsonOk({ ok: true });
}
