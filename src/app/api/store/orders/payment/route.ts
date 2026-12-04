import { confirmManualPayment, undoPaymentConfirmation } from "@/lib/decisions";
import { jsonOk, requireRole } from "../../../_helpers";

export async function POST(request: Request) {
  const auth = await requireRole(request, ["store_owner", "admin"]);
  if (auth instanceof Response) return auth;

  const body = (await request.json().catch(() => null)) as
    | { orderId?: unknown; action?: unknown; amount?: unknown }
    | null;
  const orderId = Number(body?.orderId);
  const action = body?.action ?? "confirm";
  if (action !== "confirm" && action !== "undo") {
    return Response.json({ error: "Invalid request" }, { status: 400 });
  }

  const result =
    action === "undo"
      ? await undoPaymentConfirmation(auth.profile, orderId)
      : await confirmManualPayment(auth.profile, orderId, body?.amount);
  if (!result.ok) {
    return Response.json({ error: result.error }, { status: result.status });
  }
  return jsonOk({ ok: true, already: result.already });
}
