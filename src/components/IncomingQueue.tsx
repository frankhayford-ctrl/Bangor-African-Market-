"use client";

import Link from "next/link";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { PendingOrderActions } from "@/components/OrderActions";
import { PaymentPill, StatusPill } from "@/components/StatusPill";
import { formatWhen, money } from "@/lib/format";
import type { IncomingOrder } from "@/lib/incoming";
import type { FulfillmentType } from "@/lib/types";

const POLL_MS = 5000;

type IncomingSnapshot = {
  orders: IncomingOrder[];
  error: string;
  refresh: () => void;
};

const IncomingContext = createContext<IncomingSnapshot | null>(null);

export function IncomingProvider({
  initialOrders,
  children,
}: {
  initialOrders: IncomingOrder[];
  children: ReactNode;
}) {
  const [orders, setOrders] = useState(initialOrders);
  const [error, setError] = useState("");
  const refreshRef = useRef<() => void>(() => {});

  useEffect(() => {
    let stopped = false;
    let timer = 0;
    let requestId = 0;

    async function refresh() {
      const id = ++requestId;
      try {
        const response = await fetch("/api/store/incoming", { cache: "no-store" });
        if (stopped || id !== requestId) return;
        if (!response.ok) {
          setError("Could not refresh. Showing the last list.");
          return;
        }
        const data = (await response.json()) as { orders?: IncomingOrder[] };
        if (!Array.isArray(data.orders)) {
          setError("Could not refresh. Showing the last list.");
          return;
        }
        setOrders(data.orders);
        setError("");
      } catch {
        if (!stopped && id === requestId) {
          setError("Could not refresh. Showing the last list.");
        }
      }
    }

    refreshRef.current = () => {
      void refresh();
    };

    function arm() {
      timer = window.setTimeout(() => {
        if (document.visibilityState === "visible") void refresh();
        if (!stopped) arm();
      }, POLL_MS);
    }

    function onVisible() {
      if (document.visibilityState === "visible") void refresh();
    }

    arm();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  const refresh = useCallback(() => {
    refreshRef.current();
  }, []);

  return (
    <IncomingContext.Provider value={{ orders, error, refresh }}>
      {children}
    </IncomingContext.Provider>
  );
}

export function NeedsAttentionBanner() {
  const { orders, error } = useIncoming();
  const count = orders.length;
  const waiting =
    count === 1 ? "1 order needs attention" : `${count} orders need attention`;

  return (
    <div
      className={`panel flex items-center justify-between gap-4 ${
        count > 0
          ? "border-[var(--accent)] bg-[color:rgba(217,119,6,0.1)]"
          : ""
      }`}
    >
      <div className="min-w-0">
        <p className="text-xs uppercase tracking-[0.16em] text-[var(--muted)]">
          Needs attention
        </p>
        <p className="mt-1 text-sm text-[var(--ink)]">
          {count === 0 ? "No orders waiting." : "Oldest order is at the top."}
        </p>
        <p className={`mt-1 text-sm ${error ? "text-rose-800" : "text-[var(--muted)]"}`}>
          {error || "Checks for new orders every few seconds."}
        </p>
      </div>
      <p
        className={`shrink-0 font-display text-5xl leading-none ${
          count > 0 ? "text-[var(--accent-deep)]" : "text-[var(--brand)]"
        }`}
        aria-live="polite"
        aria-atomic="true"
        data-incoming-count={count}
      >
        <span aria-hidden="true">{count}</span>
        <span className="sr-only">{waiting}</span>
      </p>
    </div>
  );
}

export function IncomingList() {
  const { orders } = useIncoming();

  if (orders.length === 0) {
    return (
      <div className="panel text-[var(--muted)]">
        Nothing waiting right now. New pending orders and unconfirmed Cash App
        or Zelle payments will show up here.
      </div>
    );
  }

  return (
    <div className="space-y-3" aria-label="Incoming orders">
      {orders.map((order) => (
        <IncomingRow key={order.id} order={order} />
      ))}
    </div>
  );
}

function IncomingRow({ order }: { order: IncomingOrder }) {
  const { refresh } = useIncoming();
  return (
    <article className="panel space-y-3">
      <Link href={`/store/orders/${order.id}`} className="block space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs uppercase tracking-[0.16em] text-[var(--muted)]">
              Order #{order.id}
            </p>
            <p className="break-words font-display text-2xl text-[var(--brand)]">
              {order.shopper_name || "Shopper"}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <StatusPill status={order.status} />
            <PaymentPill status={order.payment_status} />
          </div>
        </div>
        <p className="break-words text-sm text-[var(--ink)]">{order.items_summary}</p>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <p>
            <span className="text-[var(--muted)]">Total </span>
            <span className="font-semibold">{money(order.total_cents)}</span>
          </p>
          <p>
            <span className="text-[var(--muted)]">Fulfillment </span>
            {fulfillmentLabel(order.fulfillment_type)}
          </p>
          <p>
            <span className="text-[var(--muted)]">Placed </span>
            {formatWhen(order.created_at)}
          </p>
          <p className="font-semibold text-[var(--brand)]">View order</p>
        </div>
      </Link>
      {order.status === "pending" ? (
        <div className="border-t border-[var(--line)] pt-3">
          <PendingOrderActions
            orderId={order.id}
            paymentStatus={order.payment_status}
            onDone={refresh}
          />
        </div>
      ) : null}
    </article>
  );
}

function fulfillmentLabel(type: FulfillmentType): string {
  return type === "delivery" ? "Delivery" : "Pickup";
}

function useIncoming(): IncomingSnapshot {
  const value = useContext(IncomingContext);
  if (!value) {
    throw new Error("Incoming queue components must render inside IncomingProvider");
  }
  return value;
}
