-- Shopper-visible reason when the owner rejects a pending order.
-- Payment columns record a manual Cash App / Zelle confirmation only:
-- the amount the owner says they saw (cents), who confirmed, and when.
-- No card, bank, or payment-account details belong here.

alter table orders
  add column if not exists reject_reason text not null default '';

alter table orders
  add column if not exists payment_amount_cents integer;

alter table orders
  add column if not exists payment_confirmed_by text;

alter table orders
  add column if not exists payment_confirmed_at timestamptz;

alter table orders drop constraint if exists orders_reject_reason_length;
alter table orders
  add constraint orders_reject_reason_length
  check (char_length(reject_reason) <= 200);

alter table orders drop constraint if exists orders_payment_amount_nonnegative;
alter table orders
  add constraint orders_payment_amount_nonnegative
  check (payment_amount_cents is null or payment_amount_cents >= 0);

alter table orders drop constraint if exists orders_payment_confirmed_by_fkey;
alter table orders
  add constraint orders_payment_confirmed_by_fkey
  foreign key (payment_confirmed_by) references profiles(id);
