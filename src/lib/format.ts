import type { OrderStatus, PaymentStatus, Role } from "./types";

export function money(cents: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(cents / 100);
}

export function roleLabel(role: Role): string {
  switch (role) {
    case "shopper":
      return "Shopper";
    case "store_owner":
      return "Store owner";
    case "driver":
      return "Driver";
    case "admin":
      return "Admin";
  }
}

export function statusLabel(status: OrderStatus): string {
  switch (status) {
    case "pending":
      return "Pending";
    case "accepted":
      return "Accepted";
    case "ready":
      return "Ready";
    case "ready_for_pickup":
      return "Ready for pickup";
    case "out_for_delivery":
      return "Out for delivery";
    case "delivered":
      return "Delivered";
    case "picked_up":
      return "Picked up";
    case "cancelled":
      return "Rejected / Cancelled";
  }
}

export function paymentLabel(status: PaymentStatus): string {
  return status === "confirmed" ? "Payment confirmed" : "Awaiting payment";
}

export function formatWhen(iso: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}
