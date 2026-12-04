-- On-hand stock cannot go below zero. Clamp any bad rows so this can apply
-- on a database that already has products.
update products set stock = 0 where stock < 0;

alter table products drop constraint if exists products_stock_nonnegative;
alter table products
  add constraint products_stock_nonnegative check (stock >= 0);

-- True only after checkout has decremented stock for this order.
-- Cancellation adds those units back, and only when this flag is set,
-- so older orders are not credited stock they never reserved.
alter table orders
  add column if not exists stock_committed boolean not null default false;

-- One row per owner stock change. client_request_id makes a retried
-- submit return the first result instead of applying the change twice.
create table if not exists inventory_adjustments (
  id serial primary key,
  client_request_id text not null unique,
  product_id integer not null references products(id) on delete cascade,
  action text not null check (action in ('add', 'remove', 'set')),
  quantity integer not null check (quantity >= 0),
  stock_before integer not null check (stock_before >= 0),
  stock_after integer not null check (stock_after >= 0),
  created_at timestamptz not null default now()
);
