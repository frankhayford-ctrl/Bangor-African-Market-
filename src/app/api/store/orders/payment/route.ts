import { getOrder, notify } from "@/lib/orders";
import { sql } from "@/lib/db";
import { jsonOk, requireRole } from "../../../_helpers";

export async function POST(request: Request) {
  const auth = await requireRole(request, ["store_owner", "admin"]);
  if (auth instanceof Response) return auth;

  const body = (await request.json().catch(() => null)) as
    | { orderId?: number }
    | null;
  const orderId = Number(body?.orderId);
  if (!Number.isFinite(orderId)) {
    return Response.json({ error: "Invalid order" }, { status: 400 });
  }

  const order = await getOrder(orderId);
  if (!order) return Response.json({ error: "Order not found" }, { status: 404 });

  await sql(
    "update orders set payment_status = 'confirmed', updated_at = now() where id = $1",
    [orderId],
  );
  await notify(
    order.shopper_id,
    `Order #${orderId}`,
    "Payment confirmed. The store is preparing your order.",
    `/orders/${orderId}`,
  );

  return jsonOk({ ok: true });
}
