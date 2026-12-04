"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

export function CartQtyControls({
  productId,
  quantity,
  stock,
}: {
  productId: number;
  quantity: number;
  stock: number;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");

  async function setQty(next: number) {
    setError("");
    const res = await fetch("/api/cart", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ productId, quantity: next }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      setError(data?.error || "Could not update quantity");
      return;
    }
    startTransition(() => router.refresh());
  }

  return (
    <div className="space-y-1">
      <div className="flex items-center gap-2">
        <button
          type="button"
          className="qty-btn"
          disabled={pending || quantity <= 1}
          onClick={() => setQty(quantity - 1)}
        >
          −
        </button>
        <span className="min-w-6 text-center text-sm">{quantity}</span>
        <button
          type="button"
          className="qty-btn"
          disabled={pending || quantity >= stock}
          onClick={() => setQty(quantity + 1)}
        >
          +
        </button>
        <button
          type="button"
          className="ml-2 text-xs text-rose-700 underline-offset-2 hover:underline"
          disabled={pending}
          onClick={() => setQty(0)}
        >
          Remove
        </button>
      </div>
      {quantity > stock ? (
        <p className="text-xs font-semibold text-[var(--accent-deep)]">
          {stock <= 0 ? "Out of stock" : `Only ${stock} available`}
        </p>
      ) : null}
      {error ? <p className="text-xs text-rose-700">{error}</p> : null}
    </div>
  );
}
