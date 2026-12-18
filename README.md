# Bangor African Market

Responsive web app for a single African grocery store in Bangor, Maine.

Shoppers browse products, checkout for pickup or delivery, and pay the store manually via Cash App or Zelle. Store owners manage products and order status. Drivers claim delivery jobs. Admins oversee the platform and driver pool.

## Stack

- Next.js (App Router) + TypeScript + Tailwind
- Postgres in production (`DATABASE_URL` from Cursor apps)
- PGlite sample data locally when `DATABASE_URL` is unset
- Cursor app identity while the app is private (platform JWT)
- Email and password accounts, plus optional Google sign-in, for a public app

## Local development

```bash
npm install
env -u DATABASE_URL npm run dev
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). Local runs simulate a signed-in viewer and seed sample products until you sign in with an app account. Use the **Demo role** control in the header to try shopper, store owner, driver, and admin flows. That control is served only outside production, and only with sample data or `ALLOW_DEMO_ROLES=1`. The published app ignores the flag and does not change anyone's role from it. Signing out of an app account returns you to that simulated viewer. A real platform JWT, while the hosted app is still private, always takes precedence over an app session.

## Roles

| Role | Capabilities |
|------|----------------|
| Shopper | Browse, cart, checkout, track orders |
| Store owner | Products, order fulfillment, confirm payment, sales snapshot |
| Driver | Accept delivery jobs assigned to them, or open unassigned jobs, and mark out for delivery / delivered. A deactivated driver cannot open jobs or update them. |
| Admin | Overview, driver pool, role assignment, all orders |

## Admin access

Nobody becomes an admin just by being the first person to sign in. Set `ADMIN_EMAILS` in hosting (not in the repo) to a comma-separated list of operator emails. When someone whose **verified** email matches — platform gate while the app is private, or verified Google — they receive the admin role. Matching ignores case and spaces around each address. Email/password sign-up and password sign-in never grant admin from that list, and password sign-up refuses those addresses so nobody can claim them first. Everyone else stays a shopper until an admin assigns a role. Accounts that are already admin stay admin even when their email is not on the list.

On a fresh production database, set the variable before the operator opens the app through the private gate (or Google). Until then they are a shopper. After you add their email, they become admin the next time they sign in with a verified identity.

Local sample data still uses the **Demo role** control. That switch will not stick for an email that is listed in `ADMIN_EMAILS` when the simulated platform viewer is used, because the next page load promotes them again. On the published site the control is absent. Assign store owner or driver from Admin → Assign roles after that person has opened the app once.

```bash
ADMIN_EMAILS="owner@example.com, backup@example.com"
```

## Signing in

Shoppers can browse without an account. Cart, checkout, and orders send them to sign in and then back.

Two ways in:

- **Email and password.** Passwords are hashed with Argon2id. The session cookie is httpOnly, SameSite=Lax, and Secure on HTTPS. Sign-in and sign-up are rate limited. Emails are stored in lowercase. A new account is always a shopper. Operator emails in `ADMIN_EMAILS` cannot self-register with a password. An existing admin stays an admin. Store owner and driver roles are still assigned by an admin. There is no way for someone to pick their own role.
- **Google.** The button is shown only when both `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set. A verified Google email is linked to an existing account with that email and may receive admin when listed in `ADMIN_EMAILS`. An unverified Google email is rejected. If that person already linked a different Google account, the new one is not attached.

While the app is still private, the platform JWT is used whenever it is present, so the app keeps working before you switch it to public. Set a password on **Account** (or have an admin set a temporary one) before that switch. After the app is public, the platform header is gone and the password or Google is how people sign in.

### Password reset

Sending reset email needs a paid mail service, so that path is not wired up. The forgot-password page says so. An admin can set a temporary password from the Admin page and share it directly. A signed-in person can set or change their own password on Account. Changing a password ends that person's other email sessions.

### Environment

Set these in hosting. Do not commit them.

| Variable | Required | Purpose |
| --- | --- | --- |
| `AUTH_SECRET` | Yes, in production | Random string, at least 32 characters. Signs the Google state cookie and refuses to issue sessions in production when it is missing. |
| `GOOGLE_CLIENT_ID` | Only for Google | OAuth client id. Leave unset to hide Google and keep email sign-in. |
| `GOOGLE_CLIENT_SECRET` | Only for Google | OAuth client secret. Both values must be set or Google stays off. |
| `ADMIN_EMAILS` | For operators | Comma-separated emails promoted to admin on verified platform or Google sign-in. Set in hosting; do not commit. |
| `DATABASE_URL` | Provided by hosting | Postgres. Leave unset locally to use sample data. |

Generate a secret with `openssl rand -base64 32`.

### Google OAuth client

1. Open [Google Cloud Console](https://console.cloud.google.com/) and create or choose a project.
2. **APIs & Services → OAuth consent screen**. User type: External. Fill in the app name and a support email. Add the scopes `openid`, `email`, and `profile` (the default non-sensitive ones). Add yourself as a test user while the app is in testing. To let any Google account sign in, publish the app. These scopes do not usually require a sensitive-scope review.
3. **APIs & Services → Credentials → Create credentials → OAuth client ID**. Application type: **Web application**.
4. Authorized JavaScript origin: `https://bangor-market.apps.grok.bot`
5. Authorized redirect URI: `https://bangor-market.apps.grok.bot/api/auth/google/callback`
6. Copy the client id and secret into `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in hosting, next to `AUTH_SECRET`.

Local Google sign-in needs the same client to also list `http://127.0.0.1:3000/api/auth/google/callback` if you test it on this machine. Production only needs the `https://bangor-market.apps.grok.bot` URI.

## Order flow

`Pending → Accepted → Ready → Out for Delivery` (or `Ready for Pickup`) → `Delivered` / `Picked Up`

Payment is confirmed manually by the store before fulfillment progresses.
