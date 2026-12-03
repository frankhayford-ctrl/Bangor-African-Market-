"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { statusLabel } from "@/lib/format";
import type { OrderStatus } from "@/lib/types";

export function OrderActions({
  orderId,
  actions,
  endpoint,
}: {
  orderId: number;
  actions: Array<{ status: OrderStatus; label?: string }>;
  endpoint: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");

  async function run(status: OrderStatus) {
    setError("");
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ orderId, status }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      setError(data?.error || "Update failed");
      return;
    }
    startTransition(() => router.refresh());
  }

  if (actions.length === 0) return null;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {actions.map((action) => (
          <button
            key={action.status}
            type="button"
            disabled={pending}
            onClick={() => run(action.status)}
            className="btn-secondary !px-3 !py-2 text-sm"
          >
            {action.label || statusLabel(action.status)}
          </button>
        ))}
      </div>
      {error ? <p className="text-sm text-rose-700">{error}</p> : null}
    </div>
  );
}

export function ConfirmPaymentButton({ orderId }: { orderId: number }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");

  async function confirm() {
    setError("");
    const res = await fetch("/api/store/orders/payment", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ orderId }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      setError(data?.error || "Could not confirm payment");
      return;
    }
    startTransition(() => router.refresh());
  }

  return (
    <div>
      <button
        type="button"
        disabled={pending}
        onClick={confirm}
        className="btn-primary !px-3 !py-2 text-sm"
      >
        Confirm payment received
      </button>
      {error ? <p className="mt-1 text-sm text-rose-700">{error}</p> : null}
    </div>
  );
}

export function AcceptJobButton({ orderId }: { orderId: number }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");

  async function accept() {
    setError("");
    const res = await fetch("/api/driver/jobs", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ orderId, action: "accept" }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      setError(data?.error || "Could not accept job");
      return;
    }
    startTransition(() => router.refresh());
  }

  return (
    <div>
      <button
        type="button"
        disabled={pending}
        onClick={accept}
        className="btn-primary !px-3 !py-2 text-sm"
      >
        Accept delivery
      </button>
      {error ? <p className="mt-1 text-sm text-rose-700">{error}</p> : null}
    </div>
  );
}
