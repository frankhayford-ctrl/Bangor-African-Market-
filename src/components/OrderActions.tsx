"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { formatWhen, money, statusLabel } from "@/lib/format";
import type { OrderStatus, PaymentStatus } from "@/lib/types";

export function OrderActions({
  orderId,
  actions,
  endpoint,
}: {
  orderId: number;
  actions: Array<{ status: OrderStatus; label?: string }>;
  endpoint: string;
}) {
  const { pending, error, run } = useOrderRequest();

  if (actions.length === 0) return null;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {actions.map((action) => (
          <button
            key={action.status}
            type="button"
            disabled={pending}
            onClick={() =>
              run(endpoint, { orderId, status: action.status })
            }
            className="btn-secondary !px-3 !py-2 text-sm"
          >
            {action.label || statusLabel(action.status)}
          </button>
        ))}
      </div>
      {error ? (
        <p className="text-sm text-rose-700" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function PendingOrderActions({
  orderId,
  paymentStatus,
  onDone,
}: {
  orderId: number;
  paymentStatus: PaymentStatus;
  onDone?: () => void;
}) {
  const { pending, error, run } = useOrderRequest(onDone);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            run("/api/store/orders/status", { orderId, status: "accepted" })
          }
          className="btn-primary !px-3 !py-2 text-sm"
        >
          Accept
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => setRejecting((open) => !open)}
          className="btn-secondary !px-3 !py-2 text-sm"
          aria-expanded={rejecting}
        >
          Reject
        </button>
      </div>
      {paymentStatus !== "confirmed" ? (
        <p className="text-sm text-[var(--muted)]">
          Confirm payment on the order before accepting.
        </p>
      ) : null}
      {rejecting ? (
        <form
          className="space-y-2"
          data-order-action-open=""
          onSubmit={(event) => {
            event.preventDefault();
            void run("/api/store/orders/reject", { orderId, reason }).then(
              (ok) => {
                if (!ok) return;
                setRejecting(false);
                setReason("");
              },
            );
          }}
        >
          <label className="field">
            <span>Reason for the shopper (optional)</span>
            <textarea
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              maxLength={200}
              rows={2}
              placeholder="Short note, such as an item being unavailable"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={pending}
              className="btn-secondary !px-3 !py-2 text-sm text-rose-900"
            >
              Reject order
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => setRejecting(false)}
              className="btn-secondary !px-3 !py-2 text-sm"
            >
              Keep order
            </button>
          </div>
        </form>
      ) : null}
      {error ? (
        <p className="text-sm text-rose-700" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function PaymentDecision({
  orderId,
  status,
  paymentStatus,
  amountCents,
  confirmedByName,
  confirmedAt,
}: {
  orderId: number;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  amountCents: number | null;
  confirmedByName: string | null;
  confirmedAt: string | null;
}) {
  const { pending, error, run } = useOrderRequest();
  const [amount, setAmount] = useState("");
  const [undoArmed, setUndoArmed] = useState(false);

  if (paymentStatus === "confirmed") {
    const who = confirmedByName?.trim() || "the store";
    const when = confirmedAt ? formatWhen(confirmedAt) : "";
    return (
      <div className="space-y-2">
        <p className="text-sm text-emerald-800">
          Payment confirmed by {who}
          {when ? ` on ${when}` : ""}.
        </p>
        {amountCents != null ? (
          <p className="text-sm">Amount seen: {money(amountCents)}</p>
        ) : (
          <p className="text-sm text-[var(--muted)]">
            Amount seen was not recorded.
          </p>
        )}
        {status === "pending" ? (
          undoArmed ? (
            <div className="space-y-2" data-order-action-open="">
              <p className="text-sm">
                Undo payment confirmation? The order will show as not yet paid.
                You can confirm it again afterward.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={pending}
                  onClick={() =>
                    void run("/api/store/orders/payment", {
                      orderId,
                      action: "undo",
                    }).then((ok) => {
                      if (ok) setUndoArmed(false);
                    })
                  }
                  className="btn-secondary !px-3 !py-2 text-sm"
                >
                  Undo confirmation
                </button>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => setUndoArmed(false)}
                  className="btn-secondary !px-3 !py-2 text-sm"
                >
                  Keep it
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              disabled={pending}
              onClick={() => setUndoArmed(true)}
              className="btn-secondary !px-3 !py-2 text-sm"
            >
              Undo confirmation
            </button>
          )
        ) : (
          <p className="text-sm text-[var(--muted)]">
            {status === "cancelled"
              ? "This order is rejected, so payment confirmation stays as recorded."
              : "Payment stays confirmed once the order is accepted."}
          </p>
        )}
        {error ? (
          <p className="text-sm text-rose-700" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    );
  }

  if (status === "cancelled") {
    return (
      <p className="text-sm text-[var(--muted)]">
        Payment not yet confirmed. A rejected order cannot be marked paid here.
      </p>
    );
  }

  return (
    <form
      className="space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        void run("/api/store/orders/payment", {
          orderId,
          action: "confirm",
          amount,
        }).then((ok) => {
          if (ok) setAmount("");
        });
      }}
    >
      <label className="field max-w-xs">
        <span>Amount you saw (optional)</span>
        <input
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          inputMode="decimal"
          autoComplete="off"
          placeholder="18.50"
          aria-describedby={`amount-hint-${orderId}`}
        />
      </label>
      <p id={`amount-hint-${orderId}`} className="text-sm text-[var(--muted)]">
        A number only, such as 18.50. Leave blank to skip it. Do not enter a
        cashtag, email, phone, or confirmation code.
      </p>
      <button
        type="submit"
        disabled={pending}
        className="btn-primary !px-3 !py-2 text-sm"
      >
        Confirm payment received
      </button>
      {error ? (
        <p className="text-sm text-rose-700" role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}

export function AcceptJobButton({ orderId }: { orderId: number }) {
  const { pending, error, run } = useOrderRequest();

  return (
    <div>
      <button
        type="button"
        disabled={pending}
        onClick={() => run("/api/driver/jobs", { orderId, action: "accept" })}
        className="btn-primary !px-3 !py-2 text-sm"
      >
        Accept delivery
      </button>
      {error ? (
        <p className="mt-1 text-sm text-rose-700" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function useOrderRequest(onDone?: () => void) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [, startTransition] = useTransition();
  const [error, setError] = useState("");
  const busy = useRef(false);

  async function run(endpoint: string, body: unknown): Promise<boolean> {
    if (busy.current) return false;
    busy.current = true;
    setPending(true);
    setError("");
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as
          | { error?: string }
          | null;
        setError(data?.error || "Update failed");
        return false;
      }
      onDone?.();
      startTransition(() => router.refresh());
      return true;
    } catch {
      setError("Could not reach the store. Try again.");
      return false;
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return { pending, error, run };
}
