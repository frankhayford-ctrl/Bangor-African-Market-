import Link from "next/link";
import { CartQtyControls } from "@/components/CartControls";
import { ProductArt } from "@/components/ProductArt";
import { getCurrentProfile } from "@/lib/auth";
import { money } from "@/lib/format";
import { sql } from "@/lib/db";
import { stockIssueForLine } from "@/lib/stock";
import type { CartItem } from "@/lib/types";

export default async function CartPage() {
  const { profile } = await getCurrentProfile();
  if (!profile) {
    return (
      <div className="panel">
        <h1 className="font-display text-3xl text-[var(--brand)]">Cart</h1>
        <p className="mt-2 text-[var(--muted)]">Sign in to view your cart.</p>
      </div>
    );
  }

  const items = await sql<CartItem>(
    `select c.*, p.name, p.price_cents, p.image_tone, p.image_url, p.category,
            p.stock, p.active
     from cart_items c
     join products p on p.id = c.product_id
     where c.shopper_id = $1
     order by c.id`,
    [profile.id],
  );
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

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-4xl text-[var(--brand)]">Cart</h1>
        <p className="mt-1 text-[var(--muted)]">
          Review items, then checkout for pickup or delivery.
        </p>
      </div>

      {items.length === 0 ? (
        <div className="panel">
          <p className="text-[var(--muted)]">Your cart is empty.</p>
          <Link href="/#market" className="btn-primary mt-4 inline-flex">
            Browse products
          </Link>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
          <div className="space-y-3">
            {items.map((item) => (
              <article
                key={item.id}
                className="panel grid gap-4 sm:grid-cols-[120px_1fr]"
              >
                <div className="aspect-square overflow-hidden rounded-xl">
                  <ProductArt
                    tone={item.image_tone}
                    imageUrl={item.image_url}
                    name={item.name}
                  />
                </div>
                <div className="flex flex-col justify-between gap-3">
                  <div>
                    <h2 className="font-display text-2xl text-[var(--brand)]">
                      {item.name}
                    </h2>
                    <p className="text-sm text-[var(--muted)]">{item.category}</p>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <CartQtyControls
                      productId={item.product_id}
                      quantity={item.quantity}
                      stock={item.active ? item.stock : 0}
                    />
                    <p className="font-semibold">
                      {money(item.price_cents * item.quantity)}
                    </p>
                  </div>
                </div>
              </article>
            ))}
          </div>
          <aside className="panel h-fit space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-[var(--muted)]">Subtotal</span>
              <span className="font-display text-3xl text-[var(--brand)]">
                {money(subtotal)}
              </span>
            </div>
            <p className="text-sm text-[var(--muted)]">
              Delivery fee is calculated at checkout if you choose delivery.
            </p>
            {stockIssues.length > 0 ? (
              <div className="space-y-3">
                <ul className="space-y-1 text-sm text-rose-700">
                  {stockIssues.map((issue) => (
                    <li key={issue}>{issue}</li>
                  ))}
                </ul>
                <button type="button" disabled className="btn-primary w-full">
                  Checkout
                </button>
              </div>
            ) : (
              <Link href="/checkout" className="btn-primary w-full">
                Checkout
              </Link>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
