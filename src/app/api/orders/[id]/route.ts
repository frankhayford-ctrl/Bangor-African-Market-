import { customerOrderAccess } from "@/lib/driver-access";
import { getOrder } from "@/lib/orders";
import { getStatusReachedAt } from "@/lib/status-history";
import { orderProgressSnapshot } from "@/lib/tracker";
import { jsonOk, requireProfile } from "../../_helpers";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireProfile(request);
  if (auth instanceof Response) return auth;

  const { id } = await params;
  const orderId = Number(id);
  if (!Number.isInteger(orderId) || orderId <= 0) {
    return Response.json({ error: "Invalid order" }, { status: 400 });
  }

  const order = await getOrder(orderId);
  if (!order) return Response.json({ error: "Order not found" }, { status: 404 });

  const access = await customerOrderAccess(auth.profile, order);
  if (access === "hidden") {
    return Response.json({ error: "Order not found" }, { status: 404 });
  }
  if (access === "deny") {
    return Response.json(
      { error: "You do not have access to this order" },
      { status: 403 },
    );
  }

  const events = await getStatusReachedAt(order.id);
  return jsonOk({ order: orderProgressSnapshot(order, events) });
}
