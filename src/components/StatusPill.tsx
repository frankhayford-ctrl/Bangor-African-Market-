import { statusLabel } from "@/lib/format";
import type { OrderStatus, PaymentStatus } from "@/lib/types";

const STATUS_CLASS: Record<OrderStatus, string> = {
  pending: "bg-amber-100 text-amber-950",
  accepted: "bg-sky-100 text-sky-950",
  ready: "bg-emerald-100 text-emerald-950",
  ready_for_pickup: "bg-emerald-100 text-emerald-950",
  out_for_delivery: "bg-orange-100 text-orange-950",
  delivered: "bg-stone-200 text-stone-800",
  picked_up: "bg-stone-200 text-stone-800",
  cancelled: "bg-rose-100 text-rose-950",
};

export function StatusPill({ status }: { status: OrderStatus }) {
  return (
    <span
      className={`inline-flex rounded-md px-2.5 py-1 text-xs font-medium ${STATUS_CLASS[status]}`}
    >
      {statusLabel(status)}
    </span>
  );
}

export function PaymentPill({ status }: { status: PaymentStatus }) {
  return (
    <span
      className={`inline-flex rounded-md px-2.5 py-1 text-xs font-medium ${
        status === "confirmed"
          ? "bg-emerald-100 text-emerald-950"
          : "bg-amber-100 text-amber-950"
      }`}
    >
      {status === "confirmed" ? "Paid" : "Unpaid"}
    </span>
  );
}
