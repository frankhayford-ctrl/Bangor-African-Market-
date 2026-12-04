"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";

type Action = "add" | "remove" | "set";

export function InventoryAdjuster({
  productId,
  stock,
}: {
  productId: number;
  stock: number;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const lock = useRef(false);
  const requestIds = useRef<Partial<Record<Action, string>>>({});
  const [pending, setPending] = useState(false);
  const [addQty, setAddQty] = useState("1");
  const [removeQty, setRemoveQty] = useState("1");
  const [setQty, setSetQty] = useState(String(stock));
  const [stockSnapshot, setStockSnapshot] = useState(stock);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");

  if (stock !== stockSnapshot) {
    setStockSnapshot(stock);
    setSetQty(String(stock));
  }

  async function submit(action: Action, raw: string) {
    if (lock.current) return;
    const quantity = Number(raw);
    const whole = Number.isInteger(quantity) && quantity >= 0;
    if (!whole || (action !== "set" && quantity < 1)) {
      setNote("");
      setError(
        action === "set"
          ? "Enter a whole number, zero or more"
          : "Enter how many units to add or remove (at least 1)",
      );
      return;
    }
    lock.current = true;
    setPending(true);
    setError("");
    setNote("");
    requestIds.current[action] ??= crypto.randomUUID();
    try {
      const res = await fetch("/api/store/inventory", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          productId,
          action,
          quantity,
          requestId: requestIds.current[action],
        }),
      });
      const data = (await res.json().catch(() => null)) as
        | { error?: string; replayed?: boolean }
        | null;
      if (!res.ok) {
        setError(data?.error || "Could not update stock");
        return;
      }
      delete requestIds.current[action];
      setNote(data?.replayed ? "Already applied" : "Stock updated");
      startTransition(() => router.refresh());
    } finally {
      lock.current = false;
      setPending(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="grid gap-3 lg:grid-cols-3">
        <form
          className="flex items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void submit("add", addQty);
          }}
        >
          <label className="field min-w-0 flex-1">
            <span>Add stock</span>
            <input
              type="number"
              inputMode="numeric"
              min={1}
              step={1}
              value={addQty}
              disabled={pending}
              onChange={(event) => setAddQty(event.target.value)}
            />
          </label>
          <button type="submit" className="btn-secondary !px-3 !py-2" disabled={pending}>
            Add
          </button>
        </form>
        <form
          className="flex items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void submit("remove", removeQty);
          }}
        >
          <label className="field min-w-0 flex-1">
            <span>Remove stock</span>
            <input
              type="number"
              inputMode="numeric"
              min={1}
              step={1}
              value={removeQty}
              disabled={pending}
              onChange={(event) => setRemoveQty(event.target.value)}
            />
          </label>
          <button type="submit" className="btn-secondary !px-3 !py-2" disabled={pending}>
            Remove
          </button>
        </form>
        <form
          className="flex items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void submit("set", setQty);
          }}
        >
          <label className="field min-w-0 flex-1">
            <span>Set quantity</span>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              step={1}
              value={setQty}
              disabled={pending}
              onChange={(event) => setSetQty(event.target.value)}
            />
          </label>
          <button type="submit" className="btn-primary !px-3 !py-2" disabled={pending}>
            {pending ? "Saving…" : "Save"}
          </button>
        </form>
      </div>
      {error ? <p className="text-sm text-rose-700">{error}</p> : null}
      {note ? <p className="text-sm text-emerald-800">{note}</p> : null}
    </div>
  );
}
