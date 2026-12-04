"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

export function OutOfStockLabel() {
  return (
    <p className="text-sm font-semibold text-[var(--accent-deep)]">Out of stock</p>
  );
}

export function AddToCartButton({
  productId,
  available,
  className = "",
}: {
  productId: number;
  available: number;
  className?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const outOfStock = available <= 0;

  async function add() {
    if (outOfStock || pending) return;
    setMessage("");
    setFailed(false);
    const res = await fetch("/api/cart", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ productId, quantity: 1 }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      setFailed(true);
      setMessage(data?.error || "Could not add to cart");
      return;
    }
    setMessage("Added");
    startTransition(() => router.refresh());
  }

  return (
    <div className="flex flex-col gap-1">
      {outOfStock ? <OutOfStockLabel /> : null}
      <button
        type="button"
        onClick={add}
        disabled={pending || outOfStock}
        className={`btn-primary ${className}`}
      >
        {outOfStock ? "Out of stock" : pending ? "Adding…" : "Add to cart"}
      </button>
      {message ? (
        <p className={`text-xs ${failed ? "text-rose-700" : "text-[var(--muted)]"}`}>
          {message}
        </p>
      ) : null}
    </div>
  );
}
