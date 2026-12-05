import Link from "next/link";
import { ProductArt } from "@/components/ProductArt";
import { canAccessStore, getCurrentProfile } from "@/lib/auth";
import { money } from "@/lib/format";
import { productPhotoSrc } from "@/lib/product-art";
import { selectProductRows } from "@/lib/product-media";
import { sql } from "@/lib/db";
import type { Product } from "@/lib/types";

export default async function StoreProductsPage() {
  const { profile } = await getCurrentProfile();
  if (!profile || !canAccessStore(profile.role)) {
    return (
      <div className="panel">
        <h1 className="font-display text-3xl text-[var(--brand)]">Products</h1>
        <p className="mt-2 text-[var(--muted)]">Store owner access required.</p>
      </div>
    );
  }

  const products = await sql<Product>(
    selectProductRows("order by p.active desc, p.name"),
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href="/store" className="text-sm text-[var(--muted)] hover:text-[var(--brand)]">
            ← Dashboard
          </Link>
          <h1 className="mt-2 font-display text-4xl text-[var(--brand)]">
            Products
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/store/inventory" className="btn-secondary">
            Adjust stock
          </Link>
          <Link href="/store/products/new" className="btn-primary">
            Add product
          </Link>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {products.map((product) => (
          <article key={product.id} className="overflow-hidden rounded-2xl border border-[var(--line)] bg-white/80">
            <div className="relative aspect-[4/3] overflow-hidden">
              <ProductArt
                tone={product.image_tone}
                imageUrl={productPhotoSrc(product)}
                name={product.name}
              />
            </div>
            <div className="space-y-2 p-4">
              <div className="flex items-start justify-between gap-2">
                <h2 className="font-display text-xl text-[var(--brand)]">
                  {product.name}
                </h2>
                <span className="text-sm font-semibold">
                  {money(product.price_cents)}
                </span>
              </div>
              <p className="text-xs text-[var(--muted)]">
                {product.category} · stock {product.stock} ·{" "}
                {product.active ? "active" : "hidden"}
              </p>
              <Link
                href={`/store/products/${product.id}/edit`}
                className="btn-secondary !px-3 !py-2 text-sm"
              >
                Edit
              </Link>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
