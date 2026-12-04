"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { money } from "@/lib/format";

export function CheckoutForm({
  subtotalCents,
  deliveryFeeCents,
  cashapp,
  zelle,
  defaultName,
  defaultEmail,
  defaultPhone,
  stockIssues,
}: {
  subtotalCents: number;
  deliveryFeeCents: number;
  cashapp: string;
  zelle: string;
  defaultName: string;
  defaultEmail: string;
  defaultPhone: string;
  stockIssues: string[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [fulfillment, setFulfillment] = useState<"pickup" | "delivery">(
    "pickup",
  );
  const [error, setError] = useState("");

  const total =
    subtotalCents + (fulfillment === "delivery" ? deliveryFeeCents : 0);

  async function onSubmit(formData: FormData) {
    setError("");
    const payload = {
      fulfillmentType: fulfillment,
      name: String(formData.get("name") || ""),
      email: String(formData.get("email") || ""),
      phone: String(formData.get("phone") || ""),
      deliveryAddress: String(formData.get("deliveryAddress") || ""),
      deliveryNotes: String(formData.get("deliveryNotes") || ""),
    };
    const res = await fetch("/api/orders", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => null)) as
      | { error?: string; orderId?: number }
      | null;
    if (!res.ok || !data?.orderId) {
      setError(data?.error || "Could not place order");
      return;
    }
    startTransition(() => router.push(`/orders/${data.orderId}?placed=1`));
  }

  return (
    <form action={onSubmit} className="space-y-6">
      <section className="panel space-y-4">
        <h2 className="font-display text-2xl text-[var(--brand)]">
          Fulfillment
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {(
            [
              ["pickup", "Pickup", "Ready at the store counter"],
              ["delivery", "Delivery", `+ ${money(deliveryFeeCents)} delivery fee`],
            ] as const
          ).map(([value, title, hint]) => (
            <button
              key={value}
              type="button"
              onClick={() => setFulfillment(value)}
              className={`rounded-xl border px-4 py-4 text-left transition ${
                fulfillment === value
                  ? "border-[var(--brand)] bg-[var(--brand-soft)]"
                  : "border-[var(--line)] bg-white/70"
              }`}
            >
              <p className="font-medium text-[var(--ink)]">{title}</p>
              <p className="mt-1 text-sm text-[var(--muted)]">{hint}</p>
            </button>
          ))}
        </div>
      </section>

      <section className="panel space-y-4">
        <h2 className="font-display text-2xl text-[var(--brand)]">
          Contact
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="field">
            <span>Name</span>
            <input name="name" required defaultValue={defaultName} />
          </label>
          <label className="field">
            <span>Phone</span>
            <input name="phone" required defaultValue={defaultPhone} />
          </label>
          <label className="field sm:col-span-2">
            <span>Email</span>
            <input
              name="email"
              type="email"
              required
              defaultValue={defaultEmail}
            />
          </label>
          {fulfillment === "delivery" ? (
            <>
              <label className="field sm:col-span-2">
                <span>Delivery address</span>
                <textarea
                  name="deliveryAddress"
                  required
                  rows={3}
                  placeholder="Street, city, ZIP"
                />
              </label>
              <label className="field sm:col-span-2">
                <span>Notes for driver</span>
                <textarea name="deliveryNotes" rows={2} placeholder="Gate code, landmark…" />
              </label>
            </>
          ) : null}
        </div>
      </section>

      <section className="panel space-y-3">
        <h2 className="font-display text-2xl text-[var(--brand)]">
          Pay the store
        </h2>
        <p className="text-sm text-[var(--muted)]">
          Version 1 uses manual payment. After you place the order, send{" "}
          <strong className="text-[var(--ink)]">{money(total)}</strong> via
          Cash App or Zelle. The store confirms payment before fulfillment.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl bg-[var(--wash)] px-4 py-3">
            <p className="text-xs uppercase tracking-[0.16em] text-[var(--muted)]">
              Cash App
            </p>
            <p className="mt-1 font-medium text-[var(--ink)]">{cashapp}</p>
          </div>
          <div className="rounded-xl bg-[var(--wash)] px-4 py-3">
            <p className="text-xs uppercase tracking-[0.16em] text-[var(--muted)]">
              Zelle
            </p>
            <p className="mt-1 font-medium text-[var(--ink)]">{zelle}</p>
          </div>
        </div>
        <div className="flex items-center justify-between border-t border-[var(--line)] pt-4">
          <div>
            <p className="text-sm text-[var(--muted)]">Order total</p>
            <p className="font-display text-3xl text-[var(--brand)]">
              {money(total)}
            </p>
          </div>
          <button
            type="submit"
            disabled={pending || stockIssues.length > 0}
            className="btn-primary"
          >
            {pending ? "Placing…" : "Place order"}
          </button>
        </div>
        {stockIssues.length > 0 ? (
          <ul className="space-y-1 text-sm text-rose-700">
            {stockIssues.map((issue) => (
              <li key={issue}>{issue}</li>
            ))}
          </ul>
        ) : null}
        {error ? <p className="text-sm text-rose-700">{error}</p> : null}
      </section>
    </form>
  );
}
