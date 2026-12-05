export type Role = "shopper" | "store_owner" | "driver" | "admin";

export type OrderStatus =
  | "pending"
  | "accepted"
  | "ready"
  | "ready_for_pickup"
  | "out_for_delivery"
  | "delivered"
  | "picked_up"
  | "cancelled";

export type PaymentStatus = "unpaid" | "confirmed";
export type FulfillmentType = "pickup" | "delivery";

export type Profile = {
  id: string;
  email: string;
  name: string;
  phone: string;
  role: Role;
  created_at: string;
};

export type Store = {
  id: number;
  name: string;
  tagline: string;
  address: string;
  city: string;
  state: string;
  phone: string;
  cashapp_tag: string;
  zelle_info: string;
  approved: boolean;
  delivery_fee_cents: number;
};

export type Product = {
  id: number;
  name: string;
  description: string;
  price_cents: number;
  category: string;
  image_url: string;
  image_tone: string;
  has_photo?: boolean;
  active: boolean;
  stock: number;
  created_at: string;
  updated_at: string;
};

export type CartItem = {
  id: number;
  shopper_id: string;
  product_id: number;
  quantity: number;
  name: string;
  price_cents: number;
  image_tone: string;
  image_url: string;
  category: string;
  stock: number;
  active: boolean;
};

export type Order = {
  id: number;
  shopper_id: string;
  shopper_name: string;
  shopper_email: string;
  shopper_phone: string;
  fulfillment_type: FulfillmentType;
  status: OrderStatus;
  payment_status: PaymentStatus;
  subtotal_cents: number;
  delivery_fee_cents: number;
  total_cents: number;
  delivery_address: string;
  delivery_notes: string;
  driver_id: string | null;
  driver_name?: string | null;
  reject_reason: string;
  payment_amount_cents: number | null;
  payment_confirmed_by: string | null;
  payment_confirmed_at: string | null;
  payment_confirmed_by_name?: string | null;
  created_at: string;
  updated_at: string;
};

export type OrderItem = {
  id: number;
  order_id: number;
  product_id: number | null;
  name: string;
  price_cents: number;
  quantity: number;
};

export type Notification = {
  id: number;
  user_id: string;
  title: string;
  body: string;
  href: string;
  read: boolean;
  created_at: string;
};

export type DriverRow = {
  profile_id: string;
  active: boolean;
  vehicle_info: string;
  notes: string;
  name: string;
  email: string;
  phone: string;
};
