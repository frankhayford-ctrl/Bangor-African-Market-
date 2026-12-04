"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { OrderTracker } from "@/components/OrderTracker";
import { PaymentPill, StatusPill } from "@/components/StatusPill";
import { formatWhen, money } from "@/lib/format";
import {
  buildOrderTracker,
  isOrderProgressSnapshot,
  type OrderProgressSnapshot,
} from "@/lib/tracker";

const POLL_MS = 5000;

export function OrderStatusLive({
  initial,
  payNote,
  watchActions = false,
}: {
  initial: OrderProgressSnapshot;
  payNote?: { totalCents: number; cashapp: string; zelle: string } | null;
  /** Owner page: refresh the action buttons when the order moves, unless a form is in use. */
  watchActions?: boolean;
}) {
  const router = useRouter();
  const [polled, setPolled] = useState<OrderProgressSnapshot | null>(null);
  const [checkedAt, setCheckedAt] = useState<string | null>(null);
  const [error, setError] = useState("");
  const refreshLock = useRef(false);
  const snapshot =
    polled && Date.parse(polled.updatedAt) >= Date.parse(initial.updatedAt)
      ? polled
      : initial;

  useEffect(() => {
    let stopped = false;
    let timer = 0;
    let requestId = 0;

    async function refresh() {
      const id = ++requestId;
      try {
        const response = await fetch(`/api/orders/${initial.id}`, {
          cache: "no-store",
        });
        if (stopped || id !== requestId) return;
        if (!response.ok) {
          setError("Could not refresh. Showing the last status.");
          return;
        }
        const data = (await response.json()) as { order?: unknown };
        if (stopped || id !== requestId) return;
        if (!isOrderProgressSnapshot(data.order)) {
          setError("Could not refresh. Showing the last status.");
          return;
        }
        setPolled(data.order);
        setCheckedAt(new Date().toISOString());
        setError("");
      } catch {
        if (!stopped && id === requestId) {
          setError("Could not refresh. Showing the last status.");
        }
      }
    }

    function arm() {
      timer = window.setTimeout(() => {
        if (document.visibilityState === "visible") void refresh();
        if (!stopped) arm();
      }, POLL_MS);
    }

    function onVisible() {
      if (document.visibilityState === "visible") void refresh();
    }

    if (document.visibilityState === "visible") void refresh();
    arm();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [initial.id]);

  useEffect(() => {
    if (!watchActions) return;
    if (
      snapshot.status === initial.status &&
      snapshot.paymentStatus === initial.paymentStatus
    ) {
      refreshLock.current = false;
      return;
    }
    if (ownerActionInProgress()) return;
    if (refreshLock.current) return;
    refreshLock.current = true;
    router.refresh();
  }, [watchActions, snapshot, initial.status, initial.paymentStatus, router]);

  const model = buildOrderTracker({
    status: snapshot.status,
    fulfillment: snapshot.fulfillmentType,
    rejectReason: snapshot.rejectReason,
    events: snapshot.events,
  });

  const showPayNote =
    payNote != null &&
    snapshot.status === "pending" &&
    snapshot.paymentStatus === "unpaid";

  return (
    <>
      {showPayNote ? (
        <div className="panel border-[var(--accent)] bg-[rgba(217,119,6,0.08)]">
          <h2 className="font-display text-2xl text-[var(--brand)]">
            Order placed — pay the store
          </h2>
          <p className="mt-2 text-sm text-[var(--muted)]">
            Send <strong className="text-[var(--ink)]">{money(payNote.totalCents)}</strong> via
            Cash App <strong className="text-[var(--ink)]">{payNote.cashapp}</strong> or
            Zelle <strong className="text-[var(--ink)]">{payNote.zelle}</strong>. The
            store will confirm payment, then prepare your order.
          </p>
        </div>
      ) : null}
      <section className="panel space-y-4" data-order-status={snapshot.status}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-2xl text-[var(--brand)]">Status</h2>
            <p
              className="mt-1 text-sm text-[var(--muted)]"
              data-last-checked={checkedAt ?? ""}
            >
              {checkedAt
                ? `Last checked ${formatWhen(checkedAt)}`
                : "Watching this order for updates."}
            </p>
            {snapshot.updatedAt ? (
              <p className="text-sm text-[var(--muted)]">
                Order updated {formatWhen(snapshot.updatedAt)}
              </p>
            ) : null}
            {error ? (
              <p className="mt-1 text-sm text-rose-800" role="alert">
                {error}
              </p>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-2">
            <StatusPill status={snapshot.status} />
            <PaymentPill status={snapshot.paymentStatus} />
          </div>
        </div>

        <div aria-live="polite" aria-atomic="true">
          <OrderTracker model={model} />
          {watchActions ? null : (
            <div className="mt-4 space-y-1 text-sm">
              {snapshot.status === "cancelled" ? null : snapshot.status === "pending" ? (
                <p>The store has not accepted this order yet.</p>
              ) : (
                <p>The store accepted this order.</p>
              )}
              <p>
                {snapshot.paymentStatus === "confirmed"
                  ? "Payment confirmed."
                  : "Payment not yet confirmed."}
              </p>
            </div>
          )}
        </div>
      </section>
    </>
  );
}

function ownerActionInProgress(): boolean {
  if (typeof document === "undefined") return false;
  if (document.querySelector("[data-order-action-open]")) return true;
  const active = document.activeElement;
  if (
    active instanceof HTMLElement &&
    active.closest("[data-order-actions]") &&
    (active.tagName === "INPUT" ||
      active.tagName === "TEXTAREA" ||
      active.tagName === "SELECT")
  ) {
    return true;
  }
  const fields = document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
    "[data-order-actions] input, [data-order-actions] textarea",
  );
  for (const field of fields) {
    if (field.value.trim() !== "") return true;
  }
  return false;
}
