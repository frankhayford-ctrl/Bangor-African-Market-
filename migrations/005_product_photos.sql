-- Optional product photo and a short plain-text description.
-- The picture is stored as bytes so Postgres and local PGlite behave the
-- same way, with no file host and no new secret. Listing queries do not
-- read this table, so the bytes stay off the shop page until an image
-- request asks for them. Products that already exist simply have no row.

create table if not exists product_photos (
  product_id integer primary key references products(id) on delete cascade,
  content_type text not null
    check (content_type in ('image/jpeg', 'image/png', 'image/webp')),
  bytes bytea not null check (octet_length(bytes) > 0),
  updated_at timestamptz not null default now()
);

-- Cap descriptions at 280 characters when every current description
-- already fits. A longer note already in the database is left as-is so
-- this migration cannot fail or cut existing text. New saves are also
-- checked in the app.

do $$
begin
  if not exists (
    select 1 from products where char_length(description) > 280
  ) then
    alter table products drop constraint if exists products_description_length;
    alter table products
      add constraint products_description_length
      check (char_length(description) <= 280);
  end if;
end
$$;
