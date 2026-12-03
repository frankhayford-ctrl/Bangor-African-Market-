# Bangor African Market

Responsive web app for a single African grocery store in Bangor, Maine.

Shoppers browse products, checkout for pickup or delivery, and pay the store manually via Cash App or Zelle. Store owners manage products and order status. Drivers claim delivery jobs. Admins oversee the platform and driver pool.

## Stack

- Next.js (App Router) + TypeScript + Tailwind
- Postgres in production (`DATABASE_URL` from Cursor apps)
- PGlite sample data locally when `DATABASE_URL` is unset
- Cursor app identity for signed-in viewers (private/team publish)

## Local development

```bash
npm install
env -u DATABASE_URL npm run dev
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). Local runs simulate a signed-in viewer and seed sample products. Use the **Demo role** control in the header to try shopper, store owner, driver, and admin flows.

## Roles

| Role | Capabilities |
|------|----------------|
| Shopper | Browse, cart, checkout, track orders |
| Store owner | Products, order fulfillment, confirm payment, sales snapshot |
| Driver | Accept delivery jobs, mark out for delivery / delivered |
| Admin | Overview, driver pool, role assignment, all orders |

## Order flow

`Pending → Accepted → Ready → Out for Delivery` (or `Ready for Pickup`) → `Delivered` / `Picked Up`

Payment is confirmed manually by the store before fulfillment progresses.
