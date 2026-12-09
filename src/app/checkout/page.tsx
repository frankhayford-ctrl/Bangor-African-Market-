import Link from "next/link";
import { redirect } from "next/navigation";
import { CheckoutForm } from "@/components/CheckoutForm";
import { getCurrentProfile } from "@/lib/auth";
import { redirectTargetForShopper } from "@/lib/auth-http";
import { money } from "@/lib/format";
import { sql } from "@/lib/db";
import { stockIssueForLine } from "@/lib/stock";
import type { CartItem, Store } from "@/lib/types";

export default async function CheckoutPage() {
  const { profile } = await getCurrentProfile();
  const destination = redirectTargetForShopper(profile, "/checkout");
  if (!profile || destination) redirect(destination ?? "/sign-in");

  const items = await sql<CartItem>(
    `select c.*, p.name, p.price_cents, p.image_tone, p.image_url, p.category,
            p.stock, p.active
     from cart_items c
     join products p on p.id = c.product_id
     where c.shopper_id = $1
     order by c.id`,
    [profile.id],
  );
  const storeRows = await sql<Store>("select * from store where id = 1");
  const store = storeRows[0];
  const subtotal = items.reduce(
    (sum, item) => sum + item.price_cents * item.quantity,
    0,
  );
  const stockIssues = items.flatMap((item) => {
    const issue = stockIssueForLine(
      item.name,
      item.quantity,
      item.stock,
      item.active,
    );
    return issue ? [issue] : [];
  });

  if (items.length === 0) {
    return (
      <div className="panel space-y-3">
        <h1 className="font-display text-3xl text-[var(--brand)]">Checkout</h1>
        <p className="text-[var(--muted)]">Your cart is empty.</p>
        <Link href="/#market" className="btn-primary inline-flex">
          Browse products
        </Link>
      </div>
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
      <div className="space-y-4">
        <div>
          <h1 className="font-display text-4xl text-[var(--brand)]">Checkout</h1>
          <p className="mt-1 text-[var(--muted)]">
            Choose pickup or delivery, then pay the store by Cash App or Zelle.
          </p>
        </div>
        <CheckoutForm
          subtotalCents={subtotal}
          deliveryFeeCents={store?.delivery_fee_cents ?? 499}
          cashapp={store?.cashapp_tag || "$BangorAfricanMarket"}
          zelle={store?.zelle_info || "bangormarket@email.com"}
          defaultName={profile.name}
          defaultEmail={profile.email}
          defaultPhone={profile.phone}
          stockIssues={stockIssues}
        />
      </div>
      <aside className="panel h-fit space-y-4">
        <h2 className="font-display text-2xl text-[var(--brand)]">Order summary</h2>
        <ul className="space-y-3">
          {items.map((item) => (
            <li key={item.id} className="flex items-start justify-between gap-3 text-sm">
              <span>
                {item.quantity}× {item.name}
                {item.stock <= 0 || !item.active ? (
                  <span className="mt-1 block text-xs font-semibold text-[var(--accent-deep)]">
                    Out of stock
                  </span>
                ) : item.quantity > item.stock ? (
                  <span className="mt-1 block text-xs font-semibold text-[var(--accent-deep)]">
                    Only {item.stock} available
                  </span>
                ) : null}
              </span>
              <span className="font-medium">
                {money(item.price_cents * item.quantity)}
              </span>
            </li>
          ))}
        </ul>
        <div className="border-t border-[var(--line)] pt-3 text-sm text-[var(--muted)]">
          Subtotal {money(subtotal)} · delivery fee added if selected
        </div>
      </aside>
    </div>
  );
}
