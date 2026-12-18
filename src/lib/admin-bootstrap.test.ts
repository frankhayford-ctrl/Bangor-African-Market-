import assert from "node:assert/strict";
import { before, describe, test } from "node:test";
import { sql } from "./db";
import { emailIsListedAdmin, ensureProfile, parseAdminEmails } from "./profiles";

before(async () => {
  await sql("select 1 as ok");
});

test("ADMIN_EMAILS splits on commas and ignores case and blank entries", () => {
  assert.deepEqual(
    parseAdminEmails(" Owner@Example.com, backup@example.com , ,"),
    ["owner@example.com", "backup@example.com"],
  );
  assert.deepEqual(parseAdminEmails(undefined), []);
  assert.deepEqual(parseAdminEmails("   "), []);
  assert.equal(emailIsListedAdmin("OWNER@example.com", ["owner@example.com"]), true);
  assert.equal(emailIsListedAdmin("  ", ["owner@example.com"]), false);
  assert.equal(emailIsListedAdmin("owner@example.com", []), false);
});

describe("admin bootstrap", { concurrency: 1 }, () => {
  test("no first-user admin on an empty database", async () => {
    await withAdminEmails(undefined, async () => {
      const admins = await sql<{ count: string }>(
        "select count(*)::text as count from profiles where role = 'admin'",
      );
      assert.equal(Number(admins[0]?.count ?? 0), 0);

      const first = await ensureProfile({
        sub: "user:first-sign-in",
        email: "first@example.com",
        name: "First Person",
        emailVerified: true,
      });
      assert.equal(first.role, "shopper");

      const drivers = await sql(
        "select profile_id from drivers where profile_id = $1",
        [first.id],
      );
      assert.equal(drivers.length, 0);

      const still = await sql<{ count: string }>(
        "select count(*)::text as count from profiles where role = 'admin'",
      );
      assert.equal(Number(still[0]?.count ?? 0), 0);
    });
  });

  test("ADMIN_EMAILS promotion on sign-in, and existing admins stay admins", async () => {
    await sql(
      `insert into profiles (id, email, name, role)
       values ('user:legacy-admin', 'legacy@example.com', 'Legacy Admin', 'admin')
       on conflict (id) do update set role = 'admin', email = excluded.email`,
    );
    await sql(
      `insert into profiles (id, email, name, role)
       values ('user:listed-shopper', 'second@example.com', 'Second', 'shopper')
       on conflict (id) do update set role = 'shopper', email = excluded.email`,
    );

    await withAdminEmails(
      " Owner@Example.com, second@example.com ",
      async () => {
        const created = await ensureProfile({
          sub: "user:listed-owner",
          email: "owner@example.com",
          name: "Owner",
          emailVerified: true,
        });
        assert.equal(created.role, "admin");
        const driverRow = await sql(
          "select profile_id from drivers where profile_id = $1",
          [created.id],
        );
        assert.equal(driverRow.length, 0);

        const unverifiedListed = await ensureProfile({
          sub: "user:listed-shopper",
          email: "Second@Example.com",
          name: "Second",
          emailVerified: false,
        });
        assert.equal(unverifiedListed.role, "shopper");

        const promoted = await ensureProfile({
          sub: "user:listed-shopper",
          email: "Second@Example.com",
          name: "Second",
          emailVerified: true,
        });
        assert.equal(promoted.role, "admin");

        const legacy = await ensureProfile({
          sub: "user:legacy-admin",
          email: "legacy@example.com",
          name: "Legacy Still Admin",
          emailVerified: true,
        });
        assert.equal(legacy.role, "admin");
        assert.equal(legacy.name, "Legacy Still Admin");

        const stranger = await ensureProfile({
          sub: "user:not-listed",
          email: "stranger@example.com",
          name: "Stranger",
          emailVerified: true,
        });
        assert.equal(stranger.role, "shopper");
      },
    );
  });
});

async function withAdminEmails(
  value: string | undefined,
  run: () => Promise<void>,
) {
  const previous = process.env.ADMIN_EMAILS;
  if (value === undefined) delete process.env.ADMIN_EMAILS;
  else process.env.ADMIN_EMAILS = value;
  try {
    await run();
  } finally {
    if (previous === undefined) delete process.env.ADMIN_EMAILS;
    else process.env.ADMIN_EMAILS = previous;
  }
}
