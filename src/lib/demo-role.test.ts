import assert from "node:assert/strict";
import { before, describe, test } from "node:test";
import { sql } from "./db";
import { applyDemoRoleSwitch, demoRoleSwitchAllowed } from "./demo-role";
import type { Profile, Role } from "./types";

const production = {
  NODE_ENV: "production",
  DATABASE_URL: "postgres://market@localhost/market",
  ALLOW_DEMO_ROLES: "",
};

const localSample = {
  NODE_ENV: "development",
  DATABASE_URL: "",
  ALLOW_DEMO_ROLES: "",
};

before(async () => {
  await sql("select 1 as ok");
});

test("demo role switching is rejected in production, even with the opt-in flag or sample data", () => {
  assert.equal(demoRoleSwitchAllowed(production), false);
  assert.equal(
    demoRoleSwitchAllowed({ ...production, ALLOW_DEMO_ROLES: "1" }),
    false,
  );
  assert.equal(
    demoRoleSwitchAllowed({
      NODE_ENV: "production",
      DATABASE_URL: "",
      ALLOW_DEMO_ROLES: "1",
    }),
    false,
  );
  assert.equal(demoRoleSwitchAllowed({ NODE_ENV: "production" }), false);
});

test("demo role switching works for local sample data and an explicit non-production opt-in", () => {
  assert.equal(demoRoleSwitchAllowed(localSample), true);
  assert.equal(
    demoRoleSwitchAllowed({
      NODE_ENV: "development",
      DATABASE_URL: "postgres://market@localhost/market",
      ALLOW_DEMO_ROLES: "",
    }),
    false,
  );
  assert.equal(
    demoRoleSwitchAllowed({
      NODE_ENV: "development",
      DATABASE_URL: "postgres://market@localhost/market",
      ALLOW_DEMO_ROLES: "1",
    }),
    true,
  );
  assert.equal(
    demoRoleSwitchAllowed({
      NODE_ENV: "development",
      DATABASE_URL: "postgres://market@localhost/market",
      ALLOW_DEMO_ROLES: "true",
    }),
    false,
  );
});

describe("applying a demo role", { concurrency: 1 }, () => {
  test("a production request cannot self-promote to admin, owner, or driver", async () => {
    const shopper = await ensureShopper("user:demo-prod");
    for (const role of ["admin", "store_owner", "driver"] as const) {
      const result = await applyDemoRoleSwitch(shopper, role, production);
      assert.equal(result.ok, false);
      if (!result.ok) assert.equal(result.status, 403);
      assert.equal(await currentRole(shopper.id), "shopper");
    }
    const drivers = await sql(
      "select profile_id from drivers where profile_id = $1",
      [shopper.id],
    );
    assert.equal(drivers.length, 0);
  });

  test("local sample data can switch roles, including driver", async () => {
    const shopper = await ensureShopper("user:demo-local");
    for (const role of ["admin", "store_owner", "driver", "shopper"] as const) {
      const result = await applyDemoRoleSwitch(shopper, role, localSample);
      assert.equal(result.ok, true);
      if (result.ok) assert.equal(result.role, role);
      assert.equal(await currentRole(shopper.id), role);
    }
    const drivers = await sql<{ active: boolean }>(
      "select active from drivers where profile_id = $1",
      [shopper.id],
    );
    assert.equal(drivers[0]?.active, true);

    const invalid = await applyDemoRoleSwitch(shopper, "superadmin", localSample);
    assert.equal(invalid.ok, false);
    if (!invalid.ok) assert.equal(invalid.status, 400);
    assert.equal(await currentRole(shopper.id), "shopper");
  });
});

async function ensureShopper(id: string): Promise<Profile> {
  await sql(
    `insert into profiles (id, email, name, phone, role)
     values ($1, $2, 'Demo Shopper', '207-555-0100', 'shopper')
     on conflict (id) do update set role = 'shopper'`,
    [id, `${id}@example.com`],
  );
  await sql("delete from drivers where profile_id = $1", [id]);
  return person(id, "shopper");
}

function person(id: string, role: Role): Profile {
  return {
    id,
    email: `${id}@example.com`,
    name: "Demo Shopper",
    phone: "207-555-0100",
    role,
    created_at: new Date().toISOString(),
  };
}

async function currentRole(id: string): Promise<string> {
  const rows = await sql<{ role: string }>(
    "select role from profiles where id = $1",
    [id],
  );
  return rows[0]?.role ?? "";
}
