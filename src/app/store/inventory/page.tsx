import Link from "next/link";
import { InventoryAdjuster } from "@/components/InventoryAdjuster";
import { canAccessStore, getCurrentProfile } from "@/lib/auth";
import { sql } from "@/lib/db";
import type { Product } from "@/lib/types";

export default async function InventoryPage() {
  const { profile } = await getCurrentProfile();
  if (!profile || !canAccessStore(profile.role)) {
    return (
      <div className="panel">
        <h1 className="font-display text-3xl text-[var(--brand)]">Inventory</h1>
        <p className="mt-2 text-[var(--muted)]">Store owner access required.</p>
      </div>
    );
  }

  const products = await sql<Product>(
    "select * from products order by name",
  );
  const outOfStock = products.filter((product) => product.stock <= 0).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href="/store" className="text-sm text-[var(--muted)] hover:text-[var(--brand)]">
            ← Dashboard
          </Link>
          <h1 className="mt-2 font-display text-4xl text-[var(--brand)]">
            Inventory
          </h1>
          <p className="mt-1 text-[var(--muted)]">
            {products.length} products
            {outOfStock > 0
              ? ` · ${outOfStock} out of stock`
              : " · everything is in stock"}
          </p>
        </div>
        <Link href="/store/products" className="btn-secondary">
          Product details
        </Link>
      </div>

      {products.length === 0 ? (
        <div className="panel text-[var(--muted)]">No products yet.</div>
      ) : (
        <div className="space-y-4">
          {products.map((product) => (
            <article key={product.id} className="panel space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-2xl text-[var(--brand)]">
                    {product.name}
                  </h2>
                  <p className="text-sm text-[var(--muted)]">
                    {product.category}
                    {" · "}
                    {product.active ? "On the shelf" : "Hidden"}
                  </p>
                  {product.stock <= 0 ? (
                    <p className="mt-2 text-sm font-semibold text-[var(--accent-deep)]">
                      Out of stock
                    </p>
                  ) : null}
                </div>
                <div className="text-right">
                  <p className="text-xs uppercase tracking-[0.16em] text-[var(--muted)]">
                    On hand
                  </p>
                  <p className="font-display text-4xl text-[var(--brand)]">
                    {product.stock}
                  </p>
                </div>
              </div>
              <InventoryAdjuster productId={product.id} stock={product.stock} />
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
