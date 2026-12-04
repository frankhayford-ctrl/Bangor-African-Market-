import { listIncomingOrders } from "@/lib/incoming";
import { jsonOk, requireRole } from "../../_helpers";

export async function GET(request: Request) {
  const auth = await requireRole(request, ["store_owner", "admin"]);
  if (auth instanceof Response) return auth;

  const orders = await listIncomingOrders();
  return jsonOk({ count: orders.length, orders });
}
