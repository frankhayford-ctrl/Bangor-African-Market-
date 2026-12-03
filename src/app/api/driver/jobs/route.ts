import { sql } from "@/lib/db";
import { getOrder, notify } from "@/lib/orders";
import { jsonOk, requireRole } from "../../_helpers";

export async function POST(request: Request) {
  const auth = await requireRole(request, ["driver", "admin"]);
  if (auth instanceof Response) return auth;

  const body = (await request.json().catch(() => null)) as
    | { orderId?: number; action?: "accept" | "decline" }
    | null;
  const orderId = Number(body?.orderId);
  if (!Number.isFinite(orderId) || body?.action !== "accept") {
    return Response.json({ error: "Invalid job action" }, { status: 400 });
  }

  const order = await getOrder(orderId);
  if (!order) return Response.json({ error: "Order not found" }, { status: 404 });
  if (order.fulfillment_type !== "delivery") {
    return Response.json({ error: "Not a delivery order" }, { status: 400 });
  }
  if (order.status !== "ready" && order.status !== "out_for_delivery") {
    return Response.json({ error: "Order is not available for delivery" }, { status: 400 });
  }
  if (order.driver_id && order.driver_id !== auth.profile.id) {
    return Response.json({ error: "Another driver already claimed this job" }, { status: 409 });
  }

  await sql(
    `insert into drivers (profile_id, active, vehicle_info)
     values ($1, true, '')
     on conflict (profile_id) do update set active = true`,
    [auth.profile.id],
  );

  await sql(
    `update orders
     set driver_id = $2,
         status = case when status = 'ready' then 'out_for_delivery' else status end,
         updated_at = now()
     where id = $1`,
    [orderId, auth.profile.id],
  );

  await notify(
    order.shopper_id,
    `Order #${orderId}`,
    "A driver accepted your delivery and is on the way soon.",
    `/orders/${orderId}`,
  );

  return jsonOk({ ok: true });
}
