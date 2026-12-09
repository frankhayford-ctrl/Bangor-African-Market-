import Link from "next/link";
import { notFound } from "next/navigation";
import { AddToCartButton, OutOfStockLabel } from "@/components/AddToCartButton";
import { ShopProductPhoto } from "@/components/ShopProductPhoto";
import { getCurrentProfile } from "@/lib/auth";
import { money } from "@/lib/format";
import { productPhotoSrc } from "@/lib/product-art";
import { selectProductRows } from "@/lib/product-media";
import { sql } from "@/lib/db";
import type { Product } from "@/lib/types";

export default async function ProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const productId = Number(id);
  if (!Number.isFinite(productId)) notFound();

  const rows = await sql<Product>(
    selectProductRows("where p.id = $1 and p.active = true"),
    [productId],
  );
  const product = rows[0];
  if (!product || !product.active) notFound();

  const { profile } = await getCurrentProfile();

  return (
    <div className="grid gap-8 lg:grid-cols-[1.05fr_0.95fr]">
      <div className="relative aspect-[5/4] overflow-hidden rounded-[2rem] border border-[var(--line)]">
        <ShopProductPhoto
          tone={product.image_tone}
          imageUrl={productPhotoSrc(product)}
          name={product.name}
        />
      </div>
      <div className="space-y-5">
        <Link href="/#market" className="text-sm text-[var(--muted)] hover:text-[var(--brand)]">
          ← Back to market
        </Link>
        <div>
          <p className="text-xs uppercase tracking-[0.18em] text-[var(--muted)]">
            {product.category}
          </p>
          <h1 className="mt-2 font-display text-4xl text-[var(--brand)] sm:text-5xl">
            {product.name}
          </h1>
          {product.description ? (
            <p className="mt-4 whitespace-pre-line break-words text-lg text-[var(--muted)]">
              {product.description}
            </p>
          ) : null}
        </div>
        <p className="font-display text-3xl text-[var(--ink)]">
          {money(product.price_cents)}
        </p>
        {product.stock <= 0 ? (
          <div className="space-y-3">
            <OutOfStockLabel />
            <button type="button" disabled className="btn-primary w-full sm:w-auto">
              Out of stock
            </button>
          </div>
        ) : profile ? (
          <AddToCartButton
            productId={product.id}
            available={product.stock}
            className="w-full sm:w-auto"
          />
        ) : (
          <Link
            href={`/sign-in?next=/products/${product.id}`}
            className="btn-secondary inline-flex"
          >
            Sign in to add to cart
          </Link>
        )}
      </div>
    </div>
  );
}
