import { CheckoutError, placeOrder } from "@/lib/checkout";
import { notify, notifyRole } from "@/lib/orders";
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

  try {
    const { orderId, totalCents } = await placeOrder({
      shopperId: auth.profile.id,
      fulfillmentType,
      name,
      email,
      phone,
      deliveryAddress,
      deliveryNotes,
    });

    await notify(
      auth.profile.id,
      `Order #${orderId} placed`,
      `Send ${(totalCents / 100).toFixed(2)} via Cash App or Zelle. We will confirm payment shortly.`,
      `/orders/${orderId}`,
    );
    await notifyRole(
      ["store_owner", "admin"],
      `New order #${orderId}`,
      `${name} placed a ${fulfillmentType} order.`,
      `/store/orders/${orderId}`,
    );

    return jsonOk({ orderId });
  } catch (error) {
    if (error instanceof CheckoutError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    throw error;
  }
}
