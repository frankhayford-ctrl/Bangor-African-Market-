import { addCartItem, readAddQuantity, setCartQuantity } from "@/lib/cart";
import { jsonOk, requireProfile } from "../_helpers";

export async function POST(request: Request) {
  const auth = await requireProfile(request);
  if (auth instanceof Response) return auth;

  const body = (await request.json().catch(() => null)) as
    | { productId?: number; quantity?: number }
    | null;
  const productId = Number(body?.productId);
  const quantity = readAddQuantity(body?.quantity ?? 1);
  if (!Number.isInteger(productId) || quantity == null) {
    return Response.json(
      { error: "Quantity must be a whole number of units" },
      { status: 400 },
    );
  }

  const result = await addCartItem(auth.profile.id, productId, quantity);
  if (!result.ok) {
    return Response.json({ error: result.error }, { status: result.status });
  }
  return jsonOk({ ok: true });
}

export async function PATCH(request: Request) {
  const auth = await requireProfile(request);
  if (auth instanceof Response) return auth;

  const body = (await request.json().catch(() => null)) as
    | { productId?: number; quantity?: number }
    | null;
  const productId = Number(body?.productId);
  const quantity = Number(body?.quantity);
  if (!Number.isInteger(productId) || !Number.isInteger(quantity)) {
    return Response.json({ error: "Quantity must be a whole number" }, { status: 400 });
  }

  const result = await setCartQuantity(auth.profile.id, productId, quantity);
  if (!result.ok) {
    return Response.json({ error: result.error }, { status: result.status });
  }
  return jsonOk({ ok: true });
}
