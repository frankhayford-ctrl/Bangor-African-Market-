import { sql } from "@/lib/db";
import { notify, notifyRole } from "@/lib/orders";
import type { CartItem, Store } from "@/lib/types";
import { jsonOk, requireProfile } from "../_helpers";

export async function POST(request: Request) {
  const auth = await requireProfile(request);
  if (auth instanceof Response) return auth;

  const body = (await request.json().catch(() => null)) as {
    fulfillmentType?: "pickup" | "delivery";
    name?: string;
    email?: string;
    phone?: string;
    deliveryAddress?: string;
    deliveryNotes?: string;
  } | null;

  const fulfillmentType = body?.fulfillmentType;
  if (fulfillmentType !== "pickup" && fulfillmentType !== "delivery") {
    return Response.json({ error: "Choose pickup or delivery" }, { status: 400 });
  }

  const name = (body?.name || "").trim();
  const email = (body?.email || "").trim();
  const phone = (body?.phone || "").trim();
  const deliveryAddress = (body?.deliveryAddress || "").trim();
  const deliveryNotes = (body?.deliveryNotes || "").trim();

  if (!name || !email || !phone) {
    return Response.json({ error: "Name, email, and phone are required" }, { status: 400 });
  }
  if (fulfillmentType === "delivery" && !deliveryAddress) {
    return Response.json({ error: "Delivery address is required" }, { status: 400 });
  }

  const cart = await sql<CartItem>(
    `select c.*, p.name, p.price_cents, p.image_tone, p.image_url, p.category
     from cart_items c
     join products p on p.id = c.product_id
     where c.shopper_id = $1 and p.active = true
     order by c.id`,
    [auth.profile.id],
  );
  if (cart.length === 0) {
    return Response.json({ error: "Your cart is empty" }, { status: 400 });
  }

  const storeRows = await sql<Store>("select * from store where id = 1");
  const store = storeRows[0];
  const subtotal = cart.reduce(
    (sum, item) => sum + item.price_cents * item.quantity,
    0,
  );
  const deliveryFee =
    fulfillmentType === "delivery" ? store?.delivery_fee_cents ?? 499 : 0;
  const total = subtotal + deliveryFee;

  await sql("update profiles set name = $2, email = $3, phone = $4 where id = $1", [
    auth.profile.id,
    name,
    email,
    phone,
  ]);

  const inserted = await sql<{ id: number }>(
    `insert into orders (
      shopper_id, shopper_name, shopper_email, shopper_phone,
      fulfillment_type, status, payment_status,
      subtotal_cents, delivery_fee_cents, total_cents,
      delivery_address, delivery_notes
    ) values (
      $1,$2,$3,$4,$5,'pending','unpaid',$6,$7,$8,$9,$10
    ) returning id`,
    [
      auth.profile.id,
      name,
      email,
      phone,
      fulfillmentType,
      subtotal,
      deliveryFee,
      total,
      deliveryAddress,
      deliveryNotes,
    ],
  );
  const orderId = inserted[0].id;

  for (const item of cart) {
    await sql(
      `insert into order_items (order_id, product_id, name, price_cents, quantity)
       values ($1, $2, $3, $4, $5)`,
      [orderId, item.product_id, item.name, item.price_cents, item.quantity],
    );
  }

  await sql("delete from cart_items where shopper_id = $1", [auth.profile.id]);

  await notify(
    auth.profile.id,
    `Order #${orderId} placed`,
    `Send ${ (total / 100).toFixed(2) } via Cash App or Zelle. We will confirm payment shortly.`,
    `/orders/${orderId}`,
  );
  await notifyRole(
    ["store_owner", "admin"],
    `New order #${orderId}`,
    `${name} placed a ${fulfillmentType} order.`,
    `/store/orders/${orderId}`,
  );

  return jsonOk({ orderId });
}
