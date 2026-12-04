import { rejectPendingOrder } from "@/lib/decisions";
import { jsonOk, requireRole } from "../../../_helpers";

export async function POST(request: Request) {
  const auth = await requireRole(request, ["store_owner", "admin"]);
  if (auth instanceof Response) return auth;

  const body = (await request.json().catch(() => null)) as
    | { orderId?: unknown; reason?: unknown }
    | null;
  const orderId = Number(body?.orderId);
  const result = await rejectPendingOrder(auth.profile, orderId, body?.reason);
  if (!result.ok) {
    return Response.json({ error: result.error }, { status: result.status });
  }
  return jsonOk({ ok: true, already: result.already });
}
