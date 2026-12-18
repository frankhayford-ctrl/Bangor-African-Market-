import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { before, describe, test } from "node:test";
import { POST as signInPost } from "../app/api/auth/sign-in/route";
import { POST as signUpPost } from "../app/api/auth/sign-up/route";
import { POST as signOutPost } from "../app/api/auth/sign-out/route";
import { GET as googleStart } from "../app/api/auth/google/route";
import { POST as resetPassword } from "../app/api/admin/password-reset/route";
import { POST as demoRole } from "../app/api/profile/role/route";
import { GoogleAuthLink } from "../components/GoogleAuthLink";
import {
  adminSetTemporaryPassword,
  authPolicy,
  profileForSessionToken,
  resolveViewer,
  setOwnPassword,
  signInWithGoogle,
  signInWithPassword,
  signUp,
} from "./app-auth";
import {
  SESSION_COOKIE,
  authSecret,
  AuthConfigError,
  normalizeEmail,
  openOAuthState,
  readCookie,
  redirectTargetForShopper,
  safeNextPath,
  sealOAuthState,
  signInProviders,
} from "./auth-http";
import { sql } from "./db";
import { driverJobAccess, driverJobAudience } from "./driver-access";
import { passwordRuleError } from "./passwords";

before(async () => {
  await sql("select 1 as ok");
});

describe("app accounts", { concurrency: 1 }, () => {
  test("normalizes email and enforces the password rules", () => {
    assert.equal(normalizeEmail("  Ada@Example.com "), "ada@example.com");
    assert.equal(normalizeEmail("not-an-email"), null);
    assert.equal(passwordRuleError("short1"), "Use 10 to 128 characters.");
    assert.equal(passwordRuleError("longenough"), "Include at least one letter and one number.");
    assert.equal(passwordRuleError("correcthorse1"), null);
  });

  test("hides Google sign-in unless both client values are set", () => {
    assert.deepEqual(signInProviders({}), { google: false });
    assert.deepEqual(signInProviders({ GOOGLE_CLIENT_ID: "id" }), { google: false });
    assert.deepEqual(
      signInProviders({
        GOOGLE_CLIENT_ID: "id",
        GOOGLE_CLIENT_SECRET: "secret",
      }),
      { google: true },
    );
    const hidden = renderToStaticMarkup(
      createElement(GoogleAuthLink, { next: "/cart", enabled: false }),
    );
    assert.equal(hidden, "");
    const shown = renderToStaticMarkup(
      createElement(GoogleAuthLink, { next: "/cart", enabled: true }),
    );
    assert.match(shown, /Sign in with Google/);
    assert.match(shown, /\/api\/auth\/google\?next=%2Fcart/);
  });

  test("the Google route is not available when it is not configured", async () => {
    const previousId = process.env.GOOGLE_CLIENT_ID;
    const previousSecret = process.env.GOOGLE_CLIENT_SECRET;
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
    try {
      const res = await googleStart(
        new Request("http://127.0.0.1:3000/api/auth/google"),
      );
      assert.equal(res.status, 404);
    } finally {
      restoreEnv("GOOGLE_CLIENT_ID", previousId);
      restoreEnv("GOOGLE_CLIENT_SECRET", previousSecret);
    }
  });

  test("sign-up creates a shopper, lowercases the email, and ignores a requested role", async () => {
    const res = await signUpPost(
      formPost("/api/auth/sign-up", {
        email: "  New.Shopper@Example.com ",
        password: "correcthorse1",
        confirm: "correcthorse1",
        name: "Ama Mensah",
        role: "admin",
        next: "/cart",
      }, "198.51.100.10"),
    );
    assert.equal(res.status, 303);
    assert.equal(new URL(res.headers.get("location") ?? "").pathname, "/cart");
    const cookie = cookieHeader(res);
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /SameSite=Lax/i);
    assert.doesNotMatch(cookie, /Secure/i);
    const token = readCookie(cookie, SESSION_COOKIE);
    assert.ok(token);
    const viewer = await resolveViewer({
      claim: { verified: false },
      cookieHeader: `${SESSION_COOKIE}=${token}`,
    });
    assert.equal(viewer.authSource, "app");
    assert.equal(viewer.profile?.email, "new.shopper@example.com");
    assert.equal(viewer.profile?.role, "shopper");
    assert.equal(viewer.profile?.name, "Ama Mensah");
    const stored = await sql<{ password_hash: string }>(
      `select c.password_hash
       from app_credentials c
       join profiles p on p.id = c.profile_id
       where p.email = $1`,
      ["new.shopper@example.com"],
    );
    assert.match(stored[0]?.password_hash ?? "", /^\$argon2id\$/);
  });

  test("sign-in works, a wrong password does not, and an https cookie is Secure", async () => {
    await signUp({
      email: "signin-ok@example.com",
      password: "correcthorse1",
      confirmPassword: "correcthorse1",
      ip: "198.51.100.11",
    });
    const wrong = await signInPost(
      formPost("/api/auth/sign-in", {
        email: "signin-ok@example.com",
        password: "not-the-password1",
        next: "/orders",
      }, "198.51.100.11"),
    );
    assert.equal(new URL(wrong.headers.get("location") ?? "").searchParams.get("error"), "invalid");
    assert.equal(readCookie(cookieHeader(wrong), SESSION_COOKIE), null);

    const right = await signInPost(
      formPost(
        "/api/auth/sign-in",
        {
          email: "SIGNIN-OK@example.com",
          password: "correcthorse1",
          next: "/orders",
        },
        "198.51.100.12",
        "https://bangor-market.apps.grok.bot",
      ),
    );
    assert.equal(right.status, 303);
    assert.equal(new URL(right.headers.get("location") ?? "").pathname, "/orders");
    assert.match(cookieHeader(right), /Secure/i);
    const token = readCookie(cookieHeader(right), SESSION_COOKIE);
    const viewer = await resolveViewer({
      claim: { verified: false },
      cookieHeader: token ? `${SESSION_COOKIE}=${token}` : null,
    });
    assert.equal(viewer.profile?.role, "shopper");
  });

  test("too many failed sign-ins lock the account, even for the right password", async () => {
    const previous = authPolicy.signInEmailFailures;
    authPolicy.signInEmailFailures = 2;
    try {
      await signUp({
        email: "locked@example.com",
        password: "correcthorse1",
        confirmPassword: "correcthorse1",
        ip: "198.51.100.20",
      });
      const first = await signInWithPassword({
        email: "locked@example.com",
        password: "wrong-password1",
        ip: "198.51.100.21",
      });
      const second = await signInWithPassword({
        email: "locked@example.com",
        password: "wrong-password1",
        ip: "198.51.100.22",
      });
      const third = await signInWithPassword({
        email: "locked@example.com",
        password: "correcthorse1",
        ip: "198.51.100.23",
      });
      assert.equal(first.ok, false);
      assert.equal(second.ok, false);
      if (!first.ok) assert.equal(first.code, "invalid");
      if (!second.ok) assert.equal(second.code, "invalid");
      assert.equal(third.ok, false);
      if (!third.ok) assert.equal(third.code, "rate");
    } finally {
      authPolicy.signInEmailFailures = previous;
    }
  });

  test("sign-up is rate limited by IP", async () => {
    const previous = authPolicy.signUpIpAttempts;
    authPolicy.signUpIpAttempts = 2;
    try {
      const first = await signUp({
        email: "rate-a@example.com",
        password: "correcthorse1",
        confirmPassword: "correcthorse1",
        ip: "198.51.100.30",
      });
      const second = await signUp({
        email: "rate-b@example.com",
        password: "correcthorse1",
        confirmPassword: "correcthorse1",
        ip: "198.51.100.30",
      });
      const third = await signUp({
        email: "rate-c@example.com",
        password: "correcthorse1",
        confirmPassword: "correcthorse1",
        ip: "198.51.100.30",
      });
      assert.equal(first.ok, true);
      assert.equal(second.ok, true);
      assert.equal(third.ok, false);
      if (!third.ok) assert.equal(third.code, "rate");
    } finally {
      authPolicy.signUpIpAttempts = previous;
    }
  });

  test("password sign-up refuses ADMIN_EMAILS and never promotes on password sign-in", async () => {
    await withAdminEmails(undefined, async () => {
      const created = await signUp({
        email: "promote-me@example.com",
        password: "correcthorse1",
        confirmPassword: "correcthorse1",
        ip: "198.51.100.40",
      });
      assert.equal(created.ok, true);
      if (created.ok) assert.equal(created.profile.role, "shopper");
    });
    await withAdminEmails("Promote-Me@example.com, listed-new@example.com", async () => {
      const signed = await signInWithPassword({
        email: "promote-me@example.com",
        password: "correcthorse1",
        ip: "198.51.100.41",
      });
      assert.equal(signed.ok, true);
      if (signed.ok) assert.equal(signed.profile.role, "shopper");

      const listed = await signUp({
        email: "listed-new@example.com",
        password: "correcthorse1",
        confirmPassword: "correcthorse1",
        ip: "198.51.100.42",
      });
      assert.equal(listed.ok, false);
      if (!listed.ok) assert.equal(listed.code, "reserved");
    });
  });

  test("an existing admin stays an admin, and a driver session still uses the job rules", async () => {
    await sql(
      `insert into profiles (id, email, name, role)
       values ('user:kept-admin', 'kept-admin@example.com', 'Kept', 'admin')
       on conflict (id) do update set role = 'admin', email = excluded.email`,
    );
    const temp = await adminSetTemporaryPassword("kept-admin@example.com");
    assert.equal(temp.ok, true);
    if (!temp.ok) return;
    assert.equal(temp.role, "admin");
    const signed = await signInWithPassword({
      email: "kept-admin@example.com",
      password: temp.temporaryPassword,
      ip: "198.51.100.50",
    });
    assert.equal(signed.ok, true);
    if (signed.ok) assert.equal(signed.profile.role, "admin");

    const driver = await signUp({
      email: "driver-session@example.com",
      password: "correcthorse1",
      confirmPassword: "correcthorse1",
      ip: "198.51.100.51",
    });
    assert.equal(driver.ok, true);
    if (!driver.ok) return;
    await sql("update profiles set role = 'driver' where id = $1", [driver.profile.id]);
    const driverSignIn = await signInWithPassword({
      email: "driver-session@example.com",
      password: "correcthorse1",
      ip: "198.51.100.52",
    });
    assert.equal(driverSignIn.ok, true);
    if (!driverSignIn.ok) return;
    assert.equal(driverSignIn.profile.role, "driver");
    assert.equal(
      driverJobAccess({
        audience: driverJobAudience(driverSignIn.profile.role),
        viewerId: driverSignIn.profile.id,
        order: {
          fulfillment_type: "delivery",
          status: "ready",
          payment_status: "confirmed",
          driver_id: "user:someone-else",
        },
      }),
      "hidden",
    );
  });

  test("a shopper cannot self-escalate, and demo role switching stays locked outside sample data", async () => {
    const created = await signUp({
      email: "no-escalate@example.com",
      password: "correcthorse1",
      confirmPassword: "correcthorse1",
      ip: "198.51.100.60",
    });
    assert.equal(created.ok, true);
    if (created.ok) assert.equal(created.profile.role, "shopper");
    const rejected = await setOwnPassword({
      profileId: created.ok ? created.profile.id : "",
      currentPassword: "correcthorse1",
      newPassword: "anotherpassword2",
    });
    assert.equal(rejected.ok, true);
    const still = await sql<{ role: string }>(
      "select role from profiles where email = $1",
      ["no-escalate@example.com"],
    );
    assert.equal(still[0]?.role, "shopper");

    const previous = process.env.DATABASE_URL;
    process.env.DATABASE_URL = "postgres://production.example/market";
    try {
      const res = await demoRole(
        new Request("http://127.0.0.1:3000/api/profile/role", {
          method: "POST",
          headers: {
            origin: "http://127.0.0.1:3000",
            "content-type": "application/json",
          },
          body: JSON.stringify({ role: "admin" }),
        }),
      );
      assert.equal(res.status, 403);
    } finally {
      restoreEnv("DATABASE_URL", previous);
    }
  });

  test("protected cart, checkout, and order paths redirect to sign-in and back", () => {
    assert.equal(redirectTargetForShopper(null, "/cart"), "/sign-in?next=%2Fcart");
    assert.equal(
      redirectTargetForShopper(null, "/checkout"),
      "/sign-in?next=%2Fcheckout",
    );
    assert.equal(redirectTargetForShopper(null, "/orders"), "/sign-in?next=%2Forders");
    assert.equal(
      redirectTargetForShopper(null, "/orders/12"),
      "/sign-in?next=%2Forders%2F12",
    );
    assert.equal(redirectTargetForShopper({ id: "app:1" }, "/cart"), null);
    assert.equal(safeNextPath("https://evil.example/phish"), "/");
    assert.equal(safeNextPath("//evil.example"), "/");
    assert.equal(safeNextPath("/cart?ok=1"), "/cart?ok=1");
  });

  test("sign-in rejects a cross-site post and will not redirect off the site", async () => {
    await signUp({
      email: "redirect-safe@example.com",
      password: "correcthorse1",
      confirmPassword: "correcthorse1",
      ip: "198.51.100.70",
    });
    const cross = await signInPost(
      new Request("http://127.0.0.1:3000/api/auth/sign-in", {
        method: "POST",
        headers: {
          origin: "https://evil.example",
          "content-type": "application/x-www-form-urlencoded",
          "sec-fetch-site": "cross-site",
        },
        body: new URLSearchParams({
          email: "redirect-safe@example.com",
          password: "correcthorse1",
          next: "/cart",
        }),
      }),
    );
    assert.equal(new URL(cross.headers.get("location") ?? "").searchParams.get("error"), "origin");
    assert.equal(readCookie(cookieHeader(cross), SESSION_COOKIE), null);

    const bounced = await signInPost(
      formPost("/api/auth/sign-in", {
        email: "redirect-safe@example.com",
        password: "correcthorse1",
        next: "https://evil.example/phish",
      }, "198.51.100.71"),
    );
    const location = new URL(bounced.headers.get("location") ?? "");
    assert.equal(location.host, "127.0.0.1:3000");
    assert.equal(location.pathname, "/");
  });

  test("Google links a verified email, refuses an unverified one, and does not change roles", async () => {
    await sql(
      `insert into profiles (id, email, name, role)
       values ('user:google-owner', 'google-owner@example.com', 'Nia', 'store_owner')
       on conflict (id) do update set role = 'store_owner', email = excluded.email`,
    );
    const linked = await signInWithGoogle({
      providerAccountId: "google-sub-owner",
      email: "Google-Owner@example.com",
      emailVerified: true,
      name: "Nia Owner",
    });
    assert.equal(linked.ok, true);
    if (linked.ok) {
      assert.equal(linked.profile.id, "user:google-owner");
      assert.equal(linked.profile.role, "store_owner");
    }
    const other = await signInWithGoogle({
      providerAccountId: "google-sub-other",
      email: "google-owner@example.com",
      emailVerified: true,
      name: "Nia",
    });
    assert.equal(other.ok, false);
    if (!other.ok) assert.equal(other.code, "link");

    const unverified = await signInWithGoogle({
      providerAccountId: "google-sub-unverified",
      email: "unverified-new@example.com",
      emailVerified: false,
      name: "Nope",
    });
    assert.equal(unverified.ok, false);
    const created = await sql(
      "select id from profiles where lower(email) = $1",
      ["unverified-new@example.com"],
    );
    assert.equal(created.length, 0);

    const attack = await signInWithGoogle({
      providerAccountId: "google-sub-attack",
      email: "google-owner@example.com",
      emailVerified: false,
      name: "Nia",
    });
    assert.equal(attack.ok, false);
    const attackLink = await sql(
      "select profile_id from oauth_accounts where provider_account_id = $1",
      ["google-sub-attack"],
    );
    assert.equal(attackLink.length, 0);

    const fresh = await signInWithGoogle({
      providerAccountId: "google-sub-fresh",
      email: "fresh-google@example.com",
      emailVerified: true,
      name: "Kofi",
    });
    assert.equal(fresh.ok, true);
    if (fresh.ok) assert.equal(fresh.profile.role, "shopper");

    await withAdminEmails("google-admin@example.com", async () => {
      const admin = await signInWithGoogle({
        providerAccountId: "google-sub-admin",
        email: "google-admin@example.com",
        emailVerified: true,
        name: "Ada",
      });
      assert.equal(admin.ok, true);
      if (admin.ok) assert.equal(admin.profile.role, "admin");
    });
  });

  test("a real platform identity wins over an app session, and the local demo viewer does not", async () => {
    const account = await signUp({
      email: "session-priority@example.com",
      password: "correcthorse1",
      confirmPassword: "correcthorse1",
      ip: "198.51.100.80",
    });
    assert.equal(account.ok, true);
    if (!account.ok) return;
    const cookie = `${SESSION_COOKIE}=${account.token}`;
    const platform = await resolveViewer({
      claim: {
        verified: true,
        kind: "person",
        sub: "user:real-platform",
        email: "real-platform@example.com",
        name: "Real Person",
        simulated: false,
      },
      cookieHeader: cookie,
    });
    assert.equal(platform.authSource, "platform");
    assert.equal(platform.profile?.id, "user:real-platform");
    assert.equal(platform.profile?.role, "shopper");

    const demo = await resolveViewer({
      claim: {
        verified: true,
        kind: "person",
        sub: "user:dev",
        email: "dev@example.com",
        name: "Dev Viewer",
        simulated: true,
      },
      cookieHeader: cookie,
    });
    assert.equal(demo.authSource, "app");
    assert.equal(demo.profile?.id, account.profile.id);

    const fallback = await resolveViewer({
      claim: {
        verified: true,
        kind: "person",
        sub: "user:dev",
        email: "dev@example.com",
        name: "Dev Viewer",
        simulated: true,
      },
      cookieHeader: null,
    });
    assert.equal(fallback.authSource, "platform");
    assert.equal(fallback.profile?.email, "dev@example.com");

    const signedOut = await resolveViewer({
      claim: { verified: false },
      cookieHeader: null,
    });
    assert.equal(signedOut.profile, null);
    assert.equal(signedOut.authSource, null);

    const key = await resolveViewer({
      claim: { verified: true, kind: "key" },
      cookieHeader: cookie,
    });
    assert.equal(key.profile, null);
  });

  test("changing a password ends the old session, and an admin reset does not change the role", async () => {
    const created = await signUp({
      email: "change-me@example.com",
      password: "correcthorse1",
      confirmPassword: "correcthorse1",
      ip: "198.51.100.90",
    });
    assert.equal(created.ok, true);
    if (!created.ok) return;
    const changed = await setOwnPassword({
      profileId: created.profile.id,
      currentPassword: "wrong-password1",
      newPassword: "newpassword2",
    });
    assert.equal(changed.ok, false);
    const updated = await setOwnPassword({
      profileId: created.profile.id,
      currentPassword: "correcthorse1",
      newPassword: "newpassword2",
    });
    assert.equal(updated.ok, true);
    assert.equal(await profileForSessionToken(created.token), null);
    const oldPassword = await signInWithPassword({
      email: "change-me@example.com",
      password: "correcthorse1",
      ip: "198.51.100.91",
    });
    assert.equal(oldPassword.ok, false);
    const newPassword = await signInWithPassword({
      email: "change-me@example.com",
      password: "newpassword2",
      ip: "198.51.100.92",
    });
    assert.equal(newPassword.ok, true);
    if (newPassword.ok) assert.equal(newPassword.profile.role, "shopper");

    const reset = await adminSetTemporaryPassword("change-me@example.com");
    assert.equal(reset.ok, true);
    if (!reset.ok) return;
    assert.equal(reset.role, "shopper");
    const after = await sql<{ role: string }>(
      "select role from profiles where email = $1",
      ["change-me@example.com"],
    );
    assert.equal(after[0]?.role, "shopper");
    if (updated.ok) assert.equal(await profileForSessionToken(updated.token), null);
  });

  test("a non-admin cannot set a temporary password", async () => {
    await withAdminEmails(undefined, async () => {
      await sql(
        "update profiles set role = 'shopper' where lower(email) = 'dev@example.com'",
      );
      const res = await resetPassword(
        new Request("http://127.0.0.1:3000/api/admin/password-reset", {
          method: "POST",
          headers: {
            origin: "http://127.0.0.1:3000",
            "content-type": "application/json",
          },
          body: JSON.stringify({ email: "change-me@example.com" }),
        }),
      );
      assert.equal(res.status, 403);
    });
  });

  test("sign-out deletes the session", async () => {
    const created = await signUp({
      email: "sign-out@example.com",
      password: "correcthorse1",
      confirmPassword: "correcthorse1",
      ip: "198.51.100.100",
    });
    assert.equal(created.ok, true);
    if (!created.ok) return;
    const res = await signOutPost(
      new Request("http://127.0.0.1:3000/api/auth/sign-out", {
        method: "POST",
        headers: {
          origin: "http://127.0.0.1:3000",
          cookie: `${SESSION_COOKIE}=${created.token}`,
        },
      }),
    );
    assert.equal(res.status, 303);
    assert.match(cookieHeader(res), /Max-Age=0/i);
    assert.equal(await profileForSessionToken(created.token), null);
  });

  test("oauth state is rejected when it is tampered with", () => {
    const sealed = sealOAuthState({
      state: "abc",
      verifier: "verifier-value",
      next: "/cart",
      exp: Date.now() + 60_000,
    });
    assert.equal(openOAuthState(sealed)?.state, "abc");
    assert.equal(openOAuthState(`${sealed}x`), null);
  });

  test("production refuses to issue a session without AUTH_SECRET", () => {
    const env = process.env as Record<string, string | undefined>;
    const previousEnv = env.NODE_ENV;
    const previousSecret = env.AUTH_SECRET;
    env.NODE_ENV = "production";
    delete env.AUTH_SECRET;
    try {
      assert.throws(() => authSecret(), AuthConfigError);
    } finally {
      restoreEnv("NODE_ENV", previousEnv);
      restoreEnv("AUTH_SECRET", previousSecret);
    }
  });
});

function formPost(
  path: string,
  fields: Record<string, string>,
  ip = "198.51.100.1",
  origin = "http://127.0.0.1:3000",
) {
  return new Request(`${origin}${path}`, {
    method: "POST",
    headers: {
      origin,
      "content-type": "application/x-www-form-urlencoded",
      "x-forwarded-for": ip,
    },
    body: new URLSearchParams(fields),
  });
}

function cookieHeader(response: Response): string {
  const cookies =
    typeof response.headers.getSetCookie === "function"
      ? response.headers.getSetCookie()
      : [response.headers.get("set-cookie") ?? ""];
  return cookies.join("\n");
}

function restoreEnv(name: string, value: string | undefined) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}

async function withAdminEmails(value: string | undefined, run: () => Promise<void>) {
  const previous = process.env.ADMIN_EMAILS;
  if (value === undefined) delete process.env.ADMIN_EMAILS;
  else process.env.ADMIN_EMAILS = value;
  try {
    await run();
  } finally {
    restoreEnv("ADMIN_EMAILS", previous);
  }
}
