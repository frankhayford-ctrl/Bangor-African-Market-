import Link from "next/link";
import { ProductForm } from "@/components/ProductForm";
import { canAccessStore, getCurrentProfile } from "@/lib/auth";

export default async function NewProductPage() {
  const { profile } = await getCurrentProfile();
  if (!profile || !canAccessStore(profile.role)) {
    return (
      <div className="panel">
        <h1 className="font-display text-3xl text-[var(--brand)]">Add product</h1>
        <p className="mt-2 text-[var(--muted)]">Store owner access required.</p>
      </div>
    );
  }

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
          Add product
        </h1>
      </div>
      <ProductForm />
    </div>
  );
}
