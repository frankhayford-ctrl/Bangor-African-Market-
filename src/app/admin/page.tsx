import Link from "next/link";
import {
  AddDriverForm,
  AssignRoleForm,
  DriverActiveToggle,
  TemporaryPasswordForm,
} from "@/components/AdminForms";
import { PaymentPill, StatusPill } from "@/components/StatusPill";
import { canAccessAdmin, getCurrentProfile } from "@/lib/auth";
import { formatWhen, money, roleLabel } from "@/lib/format";
import { sql } from "@/lib/db";
import type { DriverRow, Order, Profile, Store } from "@/lib/types";

export default async function AdminPage() {
  const { profile } = await getCurrentProfile();
  if (!profile || !canAccessAdmin(profile.role)) {
    return (
      <div className="panel">
        <h1 className="font-display text-3xl text-[var(--brand)]">Admin</h1>
        <p className="mt-2 text-[var(--muted)]">
          Admin access required. Locally, switch the demo role to Admin.
        </p>
      </div>
    );
  }

  const storeRows = await sql<Store>("select * from store where id = 1");
  const store = storeRows[0];
  const orders = await sql<Order>(
    "select * from orders order by created_at desc limit 20",
  );
  const drivers = await sql<DriverRow>(
    `select d.*, p.name, p.email, p.phone
     from drivers d
     join profiles p on p.id = d.profile_id
     order by d.created_at desc`,
  );
  const profiles = await sql<Profile>(
    "select * from profiles order by created_at desc limit 20",
  );
  const stats = await sql<{
    orders: string;
    revenue: string;
    products: string;
    users: string;
  }>(
    `select
      (select count(*)::text from orders) as orders,
      (select coalesce(sum(total_cents),0)::text from orders where payment_status = 'confirmed') as revenue,
      (select count(*)::text from products where active = true) as products,
      (select count(*)::text from profiles) as users`,
  );

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-4xl text-[var(--brand)]">
          Admin overview
        </h1>
        <p className="mt-1 text-[var(--muted)]">
          Oversight for the single-store Bangor African Market platform.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["Orders", stats[0]?.orders ?? "0"],
          ["Confirmed revenue", money(Number(stats[0]?.revenue ?? 0))],
          ["Active products", stats[0]?.products ?? "0"],
          ["Users", stats[0]?.users ?? "0"],
        ].map(([label, value]) => (
          <div key={label} className="panel">
            <p className="text-xs uppercase tracking-[0.16em] text-[var(--muted)]">
              {label}
            </p>
            <p className="mt-2 font-display text-3xl text-[var(--brand)]">
              {value}
            </p>
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="panel space-y-4">
          <h2 className="font-display text-2xl text-[var(--brand)]">Store</h2>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between gap-3">
              <dt className="text-[var(--muted)]">Name</dt>
              <dd>{store?.name}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-[var(--muted)]">Approved</dt>
              <dd>{store?.approved ? "Yes" : "Pending"}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-[var(--muted)]">Cash App</dt>
              <dd>{store?.cashapp_tag}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-[var(--muted)]">Zelle</dt>
              <dd>{store?.zelle_info}</dd>
            </div>
          </dl>
          <Link href="/store" className="btn-secondary inline-flex">
            Open store dashboard
          </Link>
        </section>

        <section className="panel space-y-4">
          <h2 className="font-display text-2xl text-[var(--brand)]">
            Assign roles
          </h2>
          <p className="text-sm text-[var(--muted)]">
            Users must open the app once before you can assign their email a role.
          </p>
          <AssignRoleForm />
        </section>
      </div>

      <section className="panel space-y-4">
        <h2 className="font-display text-2xl text-[var(--brand)]">
          Temporary password
        </h2>
        <p className="text-sm text-[var(--muted)]">
          Email reset is not available. Set a temporary password for someone who
          forgot theirs, or for an operator who needs a password before the app
          is made public. The password replaces any previous one and is not sent
          by email.
        </p>
        <TemporaryPasswordForm />
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="panel space-y-4">
          <h2 className="font-display text-2xl text-[var(--brand)]">
            Driver pool
          </h2>
          <AddDriverForm />
          <div className="space-y-3">
            {drivers.length === 0 ? (
              <p className="text-sm text-[var(--muted)]">No drivers yet.</p>
            ) : (
              drivers.map((driver) => (
                <div
                  key={driver.profile_id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[var(--wash)] px-3 py-3"
                >
                  <div>
                    <p className="font-medium">{driver.name || driver.email}</p>
                    <p className="text-xs text-[var(--muted)]">
                      {driver.email} · {driver.active ? "active" : "inactive"}
                      {driver.vehicle_info ? ` · ${driver.vehicle_info}` : ""}
                    </p>
                  </div>
                  <DriverActiveToggle
                    profileId={driver.profile_id}
                    active={driver.active}
                  />
                </div>
              ))
            )}
          </div>
        </section>

        <section className="panel space-y-3">
          <h2 className="font-display text-2xl text-[var(--brand)]">
            Recent users
          </h2>
          <ul className="space-y-2">
            {profiles.map((person) => (
              <li
                key={person.id}
                className="flex items-center justify-between gap-3 rounded-xl bg-[var(--wash)] px-3 py-3 text-sm"
              >
                <span>
                  {person.name || person.email || person.id}
                  <span className="mt-0.5 block text-xs text-[var(--muted)]">
                    {person.email}
                  </span>
                </span>
                <span className="text-xs font-medium text-[var(--brand)]">
                  {roleLabel(person.role)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="space-y-3">
        <h2 className="font-display text-2xl text-[var(--brand)]">
          All recent orders
        </h2>
        <div className="space-y-3">
          {orders.map((order) => (
            <Link
              key={order.id}
              href={`/orders/${order.id}`}
              className="panel flex flex-wrap items-center justify-between gap-3"
            >
              <div>
                <p className="font-display text-xl text-[var(--brand)]">
                  #{order.id} · {order.shopper_name}
                </p>
                <p className="text-sm text-[var(--muted)]">
                  {formatWhen(order.created_at)} · {order.fulfillment_type} ·{" "}
                  {money(order.total_cents)}
                </p>
              </div>
              <div className="flex gap-2">
                <StatusPill status={order.status} />
                <PaymentPill status={order.payment_status} />
              </div>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
