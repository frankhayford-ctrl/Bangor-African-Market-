import Link from "next/link";
import { notFound } from "next/navigation";
import { ProductForm } from "@/components/ProductForm";
import { canAccessStore, getCurrentProfile } from "@/lib/auth";
import { selectProductRows } from "@/lib/product-media";
import { sql } from "@/lib/db";
import type { Product } from "@/lib/types";

export default async function EditProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { profile } = await getCurrentProfile();
  if (!profile || !canAccessStore(profile.role)) {
    return (
      <div className="panel">
        <h1 className="font-display text-3xl text-[var(--brand)]">Edit product</h1>
        <p className="mt-2 text-[var(--muted)]">Store owner access required.</p>
      </div>
    );
  }

  const { id } = await params;
  const productId = Number(id);
  if (!Number.isFinite(productId)) notFound();
  const rows = await sql<Product>(selectProductRows("where p.id = $1"), [
    productId,
  ]);
  const product = rows[0];
  if (!product) notFound();

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/store/products"
          className="text-sm text-[var(--muted)] hover:text-[var(--brand)]"
        >
          ← Products
        </Link>
        <h1 className="mt-2 font-display text-4xl text-[var(--brand)]">
          Edit {product.name}
        </h1>
      </div>
      <ProductForm product={product} />
    </div>
  );
}
