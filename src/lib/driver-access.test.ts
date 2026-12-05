import assert from "node:assert/strict";
import { before, describe, test } from "node:test";
import { sql } from "./db";
import { claimDriverJob, updateDriverJobStatus } from "./driver-actions";
import {
  customerOrderAccess,
  isActiveDriver,
  isActiveFlag,
  isOpenDeliveryJob,
  loadDriverJob,
} from "./driver-access";
import { claimDelivery, getOrder } from "./orders";
import type {
  FulfillmentType,
  OrderStatus,
  PaymentStatus,
  Profile,
  Role,
} from "./types";

const PHONE = "207-555-0199";
const NAME = "Ngozi Private";
const NOTES = "gate code 4481";
const EMAIL = "secret-ngozi@example.com";
const ITEM = "Private Egusi";
const ADDRESS = "18 Hammond St, Bangor ME";

before(async () => {
  await sql("select 1 as ok");
});

describe("driver job authorization", { concurrency: 1 }, () => {
  const shopper = person("user:sec-shopper", "shopper", "Ama Shopper");
  const driverA = person("user:sec-driver-a", "driver", "Ada Driver");
  const driverB = person("user:sec-driver-b", "driver", "Ben Driver");
  const deactivated = person("user:sec-driver-off", "driver", "Dee Driver");
  const admin = person("user:sec-admin", "admin", "Ari Admin");
  const owner = person("user:sec-owner", "store_owner", "Owen Owner");

  before(async () => {
    for (const profile of [shopper, driverA, driverB, deactivated, admin, owner]) {
      await sql(
        `insert into profiles (id, email, name, phone, role)
         values ($1, $2, $3, $4, $5)
         on conflict (id) do update
           set email = excluded.email, name = excluded.name, role = excluded.role`,
        [profile.id, profile.email, profile.name, profile.phone, profile.role],
      );
    }
    await sql(
      `insert into drivers (profile_id, active, vehicle_info)
       values ($1, true, ''), ($2, true, ''), ($3, false, '')
       on conflict (profile_id) do update set active = excluded.active`,
      [driverA.id, driverB.id, deactivated.id],
    );
    await sql(
      `insert into drivers (profile_id, active, vehicle_info, notes)
       values ($1, false, '', 'Platform admin — not an active driver')
       on conflict (profile_id) do update set active = false`,
      [admin.id],
    );
  });

  test("a driver cannot open another driver's job", async () => {
    const orderId = await insertJob({
      driverId: driverA.id,
      status: "out_for_delivery",
      payment: "confirmed",
    });

    const hidden = await loadDriverJob(driverB, orderId);
    assert.deepEqual(hidden, { access: "hidden" });
    assert.equal(JSON.stringify(hidden).includes(PHONE), false);
    assert.equal(JSON.stringify(hidden).includes(NAME), false);
    assert.equal(JSON.stringify(hidden).includes(NOTES), false);

    const claim = await claimDriverJob(driverB, { orderId, action: "accept" });
    assert.equal(claim.status, 404);
    const claimBody = await claim.json();
    assert.equal(JSON.stringify(claimBody).includes(PHONE), false);

    const status = await updateDriverJobStatus(driverB, {
      orderId,
      status: "delivered",
    });
    assert.equal(status.status, 404);

    const still = await getOrder(orderId);
    assert.equal(still?.driver_id, driverA.id);
    assert.equal(still?.status, "out_for_delivery");
    assert.equal(await claimDelivery(orderId, driverB.id), false);
    assert.equal((await getOrder(orderId))?.driver_id, driverA.id);

    const mine = await loadDriverJob(driverA, orderId);
    assert.equal(mine.access, "full");
    if (mine.access === "full") {
      assert.equal(mine.order.shopper_phone, PHONE);
      assert.equal(mine.order.shopper_name, NAME);
    }
  });

  test("unassigned jobs expose only a claim preview, and only when they are open", async () => {
    const openId = await insertJob({
      driverId: null,
      status: "ready",
      payment: "confirmed",
      items: 2,
    });
    const open = await loadDriverJob(driverB, openId);
    assert.equal(open.access, "claim");
    if (open.access !== "claim") return;
    assert.deepEqual(Object.keys(open.job).sort(), [
      "deliveryAddress",
      "id",
      "itemCount",
      "status",
      "totalCents",
      "updatedAt",
    ]);
    assert.equal(open.job.deliveryAddress, ADDRESS);
    assert.equal(open.job.itemCount, 2);

    const bulkyId = await insertJob({
      driverId: null,
      status: "ready",
      payment: "confirmed",
      items: 1,
      quantity: 2,
    });
    const bulky = await loadDriverJob(driverB, bulkyId);
    assert.equal(bulky.access, "claim");
    if (bulky.access === "claim") assert.equal(bulky.job.itemCount, 2);
    assert.equal(open.job.totalCents, 1898);
    assert.equal(open.job.status, "ready");
    const previewText = JSON.stringify(open);
    assert.equal(previewText.includes(PHONE), false);
    assert.equal(previewText.includes(NAME), false);
    assert.equal(previewText.includes(NOTES), false);
    assert.equal(previewText.includes(EMAIL), false);
    assert.equal(previewText.includes(ITEM), false);

    const statusAttempt = await updateDriverJobStatus(driverB, {
      orderId: openId,
      status: "out_for_delivery",
    });
    assert.equal(statusAttempt.status, 404);
    assert.equal((await getOrder(openId))?.status, "ready");
    assert.equal((await getOrder(openId))?.driver_id, null);

    const closed = [
      { status: "ready" as const, payment: "unpaid" as const, driverId: null },
      {
        status: "out_for_delivery" as const,
        payment: "confirmed" as const,
        driverId: null,
      },
      {
        status: "ready" as const,
        payment: "confirmed" as const,
        driverId: null,
        fulfillment: "pickup" as const,
      },
      {
        status: "delivered" as const,
        payment: "confirmed" as const,
        driverId: driverA.id,
      },
    ];
    for (const job of closed) {
      const id = await insertJob(job);
      assert.equal((await loadDriverJob(driverB, id)).access, "hidden", JSON.stringify(job));
      assert.equal(
        (await claimDriverJob(driverB, { orderId: id, action: "accept" })).status,
        404,
      );
      assert.equal(isOpenDeliveryJob({
        fulfillment_type: job.fulfillment ?? "delivery",
        status: job.status,
        payment_status: job.payment,
        driver_id: job.driverId,
      }), false);
    }

    const accepted = await claimDriverJob(driverB, { orderId: openId, action: "accept" });
    assert.equal(accepted.status, 200);
    const claimed = await getOrder(openId);
    assert.equal(claimed?.driver_id, driverB.id);
    assert.equal(claimed?.status, "out_for_delivery");
    const full = await loadDriverJob(driverB, openId);
    assert.equal(full.access, "full");
    if (full.access === "full") {
      assert.equal(full.order.shopper_phone, PHONE);
      assert.equal(full.items.some((item) => item.name === ITEM), true);
    }
    assert.equal((await loadDriverJob(driverA, openId)).access, "hidden");

    const again = await claimDriverJob(driverB, { orderId: openId, action: "accept" });
    assert.equal(again.status, 200);
    assert.equal((await again.json()).already, true);
  });

  test("owners and admins keep the full job, including one assigned to a driver", async () => {
    const orderId = await insertJob({
      driverId: driverA.id,
      status: "out_for_delivery",
      payment: "confirmed",
    });
    for (const viewer of [admin, owner]) {
      const view = await loadDriverJob(viewer, orderId);
      assert.equal(view.access, "full");
      if (view.access === "full") {
        assert.equal(view.order.shopper_phone, PHONE);
        assert.equal(view.order.delivery_notes, NOTES);
      }
    }
    assert.equal(await isActiveDriver(admin.id), false);

    const steal = await claimDriverJob(admin, { orderId, action: "accept" });
    assert.equal(steal.status, 409);
    assert.equal((await getOrder(orderId))?.driver_id, driverA.id);

    const moved = await updateDriverJobStatus(admin, {
      orderId,
      status: "delivered",
    });
    assert.equal(moved.status, 200);
    assert.equal((await getOrder(orderId))?.status, "delivered");

    const shopperView = await loadDriverJob(shopper, orderId);
    assert.deepEqual(shopperView, { access: "hidden" });
    assert.equal(
      (await claimDriverJob(owner, { orderId, action: "accept" })).status,
      403,
    );
  });

  test("a deactivated driver is blocked from jobs, claims, and status updates", async () => {
    const ownId = await insertJob({
      driverId: deactivated.id,
      status: "out_for_delivery",
      payment: "confirmed",
    });
    const openId = await insertJob({
      driverId: null,
      status: "ready",
      payment: "confirmed",
    });

    assert.equal(await isActiveDriver(deactivated.id), false);
    assert.deepEqual(await loadDriverJob(deactivated, ownId), { access: "blocked" });
    assert.deepEqual(await loadDriverJob(deactivated, openId), { access: "blocked" });

    const claim = await claimDriverJob(deactivated, { orderId: openId, action: "accept" });
    assert.equal(claim.status, 403);
    assert.equal((await claim.json()).error, "Driver account is deactivated");
    assert.equal((await getOrder(openId))?.driver_id, null);

    const status = await updateDriverJobStatus(deactivated, {
      orderId: ownId,
      status: "delivered",
    });
    assert.equal(status.status, 403);
    assert.equal((await getOrder(ownId))?.status, "out_for_delivery");

    const row = await sql<{ active: unknown }>(
      "select active from drivers where profile_id = $1",
      [deactivated.id],
    );
    assert.equal(isActiveFlag(row[0]?.active), false);

    assert.equal(
      await customerOrderAccess(deactivated, {
        shopper_id: shopper.id,
        driver_id: deactivated.id,
      }),
      "hidden",
    );
    assert.equal(
      await customerOrderAccess(driverA, {
        shopper_id: shopper.id,
        driver_id: driverA.id,
      }),
      "allow",
    );
    assert.equal(
      await customerOrderAccess(driverB, {
        shopper_id: shopper.id,
        driver_id: driverA.id,
      }),
      "hidden",
    );
    assert.equal(
      await customerOrderAccess(shopper, {
        shopper_id: shopper.id,
        driver_id: driverA.id,
      }),
      "allow",
    );
    assert.equal(
      await customerOrderAccess(driverA, {
        shopper_id: shopper.id,
        driver_id: null,
      }),
      "hidden",
    );
    assert.equal(
      await customerOrderAccess(owner, {
        shopper_id: shopper.id,
        driver_id: driverA.id,
      }),
      "allow",
    );
  });
});

function person(id: string, role: Role, name: string): Profile {
  return {
    id,
    email: `${id}@example.com`,
    name,
    phone: "207-555-0100",
    role,
    created_at: new Date().toISOString(),
  };
}

async function insertJob(input: {
  driverId: string | null;
  status: OrderStatus;
  payment: PaymentStatus;
  fulfillment?: FulfillmentType;
  items?: number;
  quantity?: number;
}): Promise<number> {
  const rows = await sql<{ id: number }>(
    `insert into orders (
       shopper_id, shopper_name, shopper_email, shopper_phone,
       fulfillment_type, status, payment_status,
       subtotal_cents, delivery_fee_cents, total_cents,
       delivery_address, delivery_notes, driver_id
     ) values (
       $1, $2, $3, $4,
       $5, $6, $7,
       1898, 0, 1898,
       $8, $9, $10
     ) returning id`,
    [
      "user:sec-shopper",
      NAME,
      EMAIL,
      PHONE,
      input.fulfillment ?? "delivery",
      input.status,
      input.payment,
      ADDRESS,
      NOTES,
      input.driverId,
    ],
  );
  const id = Number(rows[0]?.id);
  assert.ok(Number.isInteger(id));
  const count = input.items ?? 1;
  for (let i = 0; i < count; i += 1) {
    await sql(
      `insert into order_items (order_id, product_id, name, price_cents, quantity)
       values ($1, null, $2, 949, $3)`,
      [id, ITEM, input.quantity ?? 1],
    );
  }
  return id;
}
