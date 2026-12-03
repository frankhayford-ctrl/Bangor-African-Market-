"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

export function AddToCartButton({
  productId,
  className = "",
}: {
  productId: number;
  className?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState("");

  async function add() {
    setMessage("");
    const res = await fetch("/api/cart", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ productId, quantity: 1 }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      setMessage(data?.error || "Could not add to cart");
      return;
    }
    setMessage("Added");
    startTransition(() => router.refresh());
  }

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        onClick={add}
        disabled={pending}
        className={`btn-primary ${className}`}
      >
        {pending ? "Adding…" : "Add to cart"}
      </button>
      {message ? (
        <p className="text-xs text-[var(--muted)]">{message}</p>
      ) : null}
    </div>
  );
}
