"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

export function CartQtyControls({
  productId,
  quantity,
}: {
  productId: number;
  quantity: number;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  async function setQty(next: number) {
    const res = await fetch("/api/cart", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ productId, quantity: next }),
    });
    if (res.ok) startTransition(() => router.refresh());
  }

  return (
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
        disabled={pending}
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
  );
}
