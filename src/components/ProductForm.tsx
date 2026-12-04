"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { Product } from "@/lib/types";

export function ProductForm({ product }: { product?: Product }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");

  async function onSubmit(formData: FormData) {
    setError("");
    const payload = {
      id: product?.id,
      name: String(formData.get("name") || ""),
      description: String(formData.get("description") || ""),
      price: String(formData.get("price") || ""),
      category: String(formData.get("category") || ""),
      imageUrl: String(formData.get("imageUrl") || ""),
      imageTone: String(formData.get("imageTone") || "palm"),
      stock: Number(formData.get("stock") || 20),
      active: formData.get("active") === "on",
    };

    const res = await fetch("/api/store/products", {
      method: product ? "PATCH" : "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => null)) as
      | { error?: string; id?: number }
      | null;
    if (!res.ok) {
      setError(data?.error || "Could not save product");
      return;
    }
    startTransition(() => router.push("/store/products"));
  }

  return (
    <form action={onSubmit} className="panel grid gap-4 sm:grid-cols-2">
      <label className="field sm:col-span-2">
        <span>Name</span>
        <input name="name" required defaultValue={product?.name} />
      </label>
      <label className="field sm:col-span-2">
        <span>Description</span>
        <textarea
          name="description"
          rows={3}
          defaultValue={product?.description}
        />
      </label>
      <label className="field">
        <span>Price (USD)</span>
        <input
          name="price"
          type="number"
          step="0.01"
          min="0"
          required
          defaultValue={
            product ? (product.price_cents / 100).toFixed(2) : "9.99"
          }
        />
      </label>
      <label className="field">
        <span>Stock</span>
        <input
          name="stock"
          type="number"
          inputMode="numeric"
          min="0"
          step="1"
          defaultValue={product?.stock ?? 20}
        />
      </label>
      <label className="field">
        <span>Category</span>
        <input
          name="category"
          defaultValue={product?.category ?? "Grocery"}
          required
        />
      </label>
      <label className="field">
        <span>Image tone</span>
        <select name="imageTone" defaultValue={product?.image_tone ?? "palm"}>
          {[
            "palm",
            "seed",
            "plantain",
            "fufu",
            "spice",
            "fish",
            "rice",
            "shito",
            "leaf",
            "drink",
            "snack",
            "crayfish",
          ].map((tone) => (
            <option key={tone} value={tone}>
              {tone}
            </option>
          ))}
        </select>
      </label>
      <label className="field sm:col-span-2">
        <span>Photo URL (optional)</span>
        <input
          name="imageUrl"
          placeholder="https://…"
          defaultValue={product?.image_url}
        />
      </label>
      <label className="flex items-center gap-2 text-sm text-[var(--ink)] sm:col-span-2">
        <input
          type="checkbox"
          name="active"
          defaultChecked={product?.active ?? true}
        />
        Active on the shop floor
      </label>
      {error ? (
        <p className="text-sm text-rose-700 sm:col-span-2">{error}</p>
      ) : null}
      <div className="sm:col-span-2">
        <button type="submit" disabled={pending} className="btn-primary">
          {pending ? "Saving…" : product ? "Save changes" : "Add product"}
        </button>
      </div>
    </form>
  );
}
