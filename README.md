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

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). Local runs simulate a signed-in viewer and seed sample products. Use the **Demo role** control in the header to try shopper, store owner, driver, and admin flows. That control is served only outside production, and only with sample data or `ALLOW_DEMO_ROLES=1`. The published app ignores the flag and does not change anyone's role from it.

## Roles

| Role | Capabilities |
|------|----------------|
| Shopper | Browse, cart, checkout, track orders |
| Store owner | Products, order fulfillment, confirm payment, sales snapshot |
| Driver | Accept delivery jobs assigned to them, or open unassigned jobs, and mark out for delivery / delivered. A deactivated driver cannot open jobs or update them. |
| Admin | Overview, driver pool, role assignment, all orders |

## Admin access

Nobody becomes an admin just by being the first person to sign in. Set `ADMIN_EMAILS` to a comma-separated list of operator emails. When someone whose email matches signs in, they receive the admin role. Matching ignores case and spaces around each address. Everyone else stays a shopper until an admin assigns a role. Accounts that are already admin stay admin even when their email is not on the list.

Listed emails are set to admin on each sign-in, so that role sticks. On a fresh production database, set the variable before the operator signs in — until then they are a shopper. After you add their email, they become admin the next time they sign in.

Local sample data still uses the **Demo role** control. That switch will not stick for an email that is listed in `ADMIN_EMAILS`, because the next page load promotes them again. On the published site the control is absent. Assign store owner or driver from Admin → Assign roles after that person has opened the app once. An email in `ADMIN_EMAILS` is set back to admin on the next visit, so preview those roles with a second account.

```bash
ADMIN_EMAILS="owner@example.com, backup@example.com"
```

## Order flow

`Pending → Accepted → Ready → Out for Delivery` (or `Ready for Pickup`) → `Delivered` / `Picked Up`

Payment is confirmed manually by the store before fulfillment progresses.
