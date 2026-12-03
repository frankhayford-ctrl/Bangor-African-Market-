import { sql } from "@/lib/db";
import { jsonOk, requireProfile } from "../_helpers";

export async function POST(request: Request) {
  const auth = await requireProfile(request);
  if (auth instanceof Response) return auth;

  const body = (await request.json().catch(() => null)) as
    | { productId?: number; quantity?: number }
    | null;
  const productId = Number(body?.productId);
  const quantity = Math.max(1, Number(body?.quantity ?? 1));
  if (!Number.isFinite(productId)) {
    return Response.json({ error: "Invalid product" }, { status: 400 });
  }

  const products = await sql<{ id: number; active: boolean }>(
    "select id, active from products where id = $1",
    [productId],
  );
  if (!products[0]?.active) {
    return Response.json({ error: "Product unavailable" }, { status: 404 });
  }

  await sql(
    `insert into cart_items (shopper_id, product_id, quantity)
     values ($1, $2, $3)
     on conflict (shopper_id, product_id)
     do update set quantity = cart_items.quantity + excluded.quantity`,
    [auth.profile.id, productId, quantity],
  );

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
  if (!Number.isFinite(productId) || !Number.isFinite(quantity)) {
    return Response.json({ error: "Invalid cart update" }, { status: 400 });
  }

  if (quantity <= 0) {
    await sql(
      "delete from cart_items where shopper_id = $1 and product_id = $2",
      [auth.profile.id, productId],
    );
  } else {
    await sql(
      `update cart_items set quantity = $3
       where shopper_id = $1 and product_id = $2`,
      [auth.profile.id, productId, quantity],
    );
  }

  return jsonOk({ ok: true });
}
