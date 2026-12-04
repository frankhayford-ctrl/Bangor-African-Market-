import { adjustProductStock } from "@/lib/inventory";
import { jsonOk, requireRole } from "../../_helpers";

export async function POST(request: Request) {
  const auth = await requireRole(request, ["store_owner", "admin"]);
  if (auth instanceof Response) return auth;

  const body = (await request.json().catch(() => null)) as {
    productId?: unknown;
    action?: unknown;
    quantity?: unknown;
    requestId?: unknown;
  } | null;

  const result = await adjustProductStock({
    productId: body?.productId,
    action: body?.action,
    quantity: body?.quantity,
    requestId: body?.requestId,
  });
  if (!result.ok) {
    return Response.json({ error: result.error }, { status: result.status });
  }
  return jsonOk({ ok: true, stock: result.stock, replayed: result.replayed });
}
