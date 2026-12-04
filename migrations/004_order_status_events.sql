-- When each order step was reached. One row per order and status.
-- Pending is backfilled from the order's placed time. Later steps on
-- orders that already exist are left blank rather than guessed.

create table if not exists order_status_events (
  id serial primary key,
  order_id integer not null references orders(id) on delete cascade,
  status text not null check (status in (
    'pending', 'accepted', 'ready', 'ready_for_pickup',
    'out_for_delivery', 'delivered', 'picked_up', 'cancelled'
  )),
  reached_at timestamptz not null default now(),
  unique (order_id, status)
);

insert into order_status_events (order_id, status, reached_at)
select o.id, 'pending', o.created_at
from orders o
where not exists (
  select 1 from order_status_events e
  where e.order_id = o.id and e.status = 'pending'
);
