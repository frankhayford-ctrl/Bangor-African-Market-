create table if not exists profiles (
  id text primary key,
  email text not null default '',
  name text not null default '',
  phone text not null default '',
  role text not null default 'shopper'
    check (role in ('shopper', 'store_owner', 'driver', 'admin')),
  created_at timestamptz not null default now()
);

create table if not exists store (
  id integer primary key check (id = 1),
  name text not null,
  tagline text not null default '',
  address text not null default '',
  city text not null default 'Bangor',
  state text not null default 'ME',
  phone text not null default '',
  cashapp_tag text not null default '',
  zelle_info text not null default '',
  approved boolean not null default true,
  delivery_fee_cents integer not null default 499,
  created_at timestamptz not null default now()
);

create table if not exists products (
  id serial primary key,
  name text not null,
  description text not null default '',
  price_cents integer not null check (price_cents >= 0),
  category text not null default 'Grocery',
  image_url text not null default '',
  image_tone text not null default 'palm',
  active boolean not null default true,
  stock integer not null default 50,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists cart_items (
  id serial primary key,
  shopper_id text not null references profiles(id) on delete cascade,
  product_id integer not null references products(id) on delete cascade,
  quantity integer not null default 1 check (quantity > 0),
  unique (shopper_id, product_id)
);

create table if not exists orders (
  id serial primary key,
  shopper_id text not null references profiles(id),
  shopper_name text not null default '',
  shopper_email text not null default '',
  shopper_phone text not null default '',
  fulfillment_type text not null check (fulfillment_type in ('pickup', 'delivery')),
  status text not null default 'pending'
    check (status in (
      'pending', 'accepted', 'ready', 'ready_for_pickup',
      'out_for_delivery', 'delivered', 'picked_up', 'cancelled'
    )),
  payment_status text not null default 'unpaid'
    check (payment_status in ('unpaid', 'confirmed')),
  subtotal_cents integer not null default 0,
  delivery_fee_cents integer not null default 0,
  total_cents integer not null default 0,
  delivery_address text not null default '',
  delivery_notes text not null default '',
  driver_id text references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists order_items (
  id serial primary key,
  order_id integer not null references orders(id) on delete cascade,
  product_id integer,
  name text not null,
  price_cents integer not null,
  quantity integer not null check (quantity > 0)
);

create table if not exists drivers (
  profile_id text primary key references profiles(id) on delete cascade,
  active boolean not null default true,
  vehicle_info text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists notifications (
  id serial primary key,
  user_id text not null references profiles(id) on delete cascade,
  title text not null,
  body text not null default '',
  href text not null default '',
  read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_products_active on products(active);
create index if not exists idx_orders_status on orders(status);
create index if not exists idx_orders_shopper on orders(shopper_id);
create index if not exists idx_orders_driver on orders(driver_id);
create index if not exists idx_notifications_user on notifications(user_id, read);
create index if not exists idx_cart_shopper on cart_items(shopper_id);
