import assert from "node:assert/strict";
import { before, describe, test } from "node:test";
import { POST as passwordPost } from "../app/api/auth/password/route";
import { POST as signInPost } from "../app/api/auth/sign-in/route";
import { POST as signUpPost } from "../app/api/auth/sign-up/route";
import { POST as signOutPost } from "../app/api/auth/sign-out/route";
import { profileForSessionToken, signUp } from "./app-auth";
import {
  CSRF_FIELD,
  CSRF_NONCE_COOKIE,
  CSRF_NONCE_COOKIE_SECURE,
  CSRF_TTL_SECONDS,
  SESSION_COOKIE,
  createCsrfToken,
  csrfNonceFromCookieHeader,
  csrfNonceFromRequest,
  csrfTokenForForm,
  isInternalHost,
  readCookie,
  redirectLocation,
  redirectTo,
  sameOrigin,
  verifyCsrfRequest,
  verifyCsrfToken,
} from "./auth-http";
import { sql } from "./db";

const APP = "https://bangor-market.apps.grok.bot";
const APP_HOST = "bangor-market.apps.grok.bot";
const NONCE = "n".repeat(43);
const OTHER_NONCE = "m".repeat(43);

before(async () => {
  await sql("select 1 as ok");
});

function req(headers: Record<string, string> = {}, url = `http://${APP_HOST}/api/auth/password`) {
  return new Request(url, { method: "POST", headers });
}

function cookieHeader(response: Response): string {
  return response.headers.getSetCookie().join("\n");
}

function locationOf(response: Response): URL {
  return new URL(response.headers.get("location") ?? "", "http://base.invalid");
}

describe("csrf tokens", () => {
  const now = Date.UTC(2026, 11, 18, 12, 0, 0);

  test("round-trips for the same purpose and binding", () => {
    const token = createCsrfToken("password", "user:1", now);
    assert.match(token, /^\d+\.[A-Za-z0-9_-]{43}$/);
    assert.equal(verifyCsrfToken(token, "password", "user:1", now), true);
    assert.equal(verifyCsrfToken(token, "password", "user:1", now + 60_000), true);
  });

  test("rejects tampered tokens", () => {
    const token = createCsrfToken("password", "user:1", now);
    const [ts, mac] = token.split(".");
    const flipped = mac.slice(0, -1) + (mac.endsWith("A") ? "B" : "A");
    assert.equal(verifyCsrfToken(`${ts}.${flipped}`, "password", "user:1", now), false);
    assert.equal(verifyCsrfToken(`${Number(ts) + 1}.${mac}`, "password", "user:1", now), false);
    assert.equal(verifyCsrfToken(`${ts}.${mac}x`, "password", "user:1", now), false);
    assert.equal(verifyCsrfToken("", "password", "user:1", now), false);
    assert.equal(verifyCsrfToken(null, "password", "user:1", now), false);
    assert.equal(verifyCsrfToken("garbage", "password", "user:1", now), false);
  });

  test("rejects expired and far-future tokens", () => {
    const token = createCsrfToken("password", "user:1", now);
    assert.equal(
      verifyCsrfToken(token, "password", "user:1", now + (CSRF_TTL_SECONDS + 1) * 1000),
      false,
    );
    const future = createCsrfToken("password", "user:1", now + 10 * 60_000);
    assert.equal(verifyCsrfToken(future, "password", "user:1", now), false);
  });

  test("rejects a token for another profile, purpose, or nonce", () => {
    const token = createCsrfToken("password", "user:1", now);
    assert.equal(verifyCsrfToken(token, "password", "user:2", now), false);
    assert.equal(verifyCsrfToken(token, "sign-out", "user:1", now), false);
    assert.equal(verifyCsrfToken(token, "password", null, now), false);
    const anon = createCsrfToken("sign-in", NONCE, now);
    assert.equal(verifyCsrfToken(anon, "sign-in", OTHER_NONCE, now), false);
    assert.equal(verifyCsrfToken(anon, "sign-up", NONCE, now), false);
  });

  test("form tokens are empty without a binding", () => {
    assert.equal(csrfTokenForForm("sign-in", null), "");
    assert.ok(verifyCsrfToken(csrfTokenForForm("sign-in", NONCE), "sign-in", NONCE));
  });
});

describe("header checks when the browser hides the origin", () => {
  test("Origin null with Sec-Fetch-Site same-origin is accepted", () => {
    assert.equal(sameOrigin(req({ origin: "null", "sec-fetch-site": "same-origin" })), true);
    assert.equal(sameOrigin(req({ "sec-fetch-site": "same-origin" })), true);
  });

  test("Origin null is rejected for cross-site and same-site without a token", () => {
    assert.equal(sameOrigin(req({ origin: "null", "sec-fetch-site": "cross-site" })), false);
    assert.equal(sameOrigin(req({ origin: "null", "sec-fetch-site": "same-site" })), false);
    assert.equal(sameOrigin(req({ origin: "null" })), false);
    assert.equal(sameOrigin(req({ "sec-fetch-site": "none" })), false);
  });

  test("a mismatched real Origin is still rejected even if Sec-Fetch-Site says same-origin", () => {
    assert.equal(
      sameOrigin(req({ origin: "https://evil.example", "sec-fetch-site": "same-origin" })),
      false,
    );
  });
});

describe("verifyCsrfRequest", () => {
  const profileToken = () => createCsrfToken("password", "user:1");
  const check = (headers: Record<string, string>, token: string | null, binding = "user:1") =>
    verifyCsrfRequest(req(headers), { purpose: "password", binding, token });

  test("Origin null cross-site needs a valid token", () => {
    const headers = { origin: "null", "sec-fetch-site": "cross-site" };
    assert.equal(check(headers, null), false);
    assert.equal(check(headers, profileToken()), true);
    assert.equal(check(headers, profileToken(), "user:2"), false);
  });

  test("missing Origin without Sec-Fetch-Site needs a valid token", () => {
    assert.equal(check({}, null), false);
    assert.equal(check({}, "1.bad"), false);
    assert.equal(check({}, profileToken()), true);
  });

  test("Sec-Fetch-Site cross-site with a matching Origin is rejected without a token", () => {
    assert.equal(check({ origin: APP, "sec-fetch-site": "cross-site" }, null), false);
  });

  test("a proxy-rewritten internal Host passes with a valid token only", () => {
    const internal = new Request("http://web:3000/api/auth/password", {
      method: "POST",
      headers: { host: "web:3000", origin: APP, "sec-fetch-site": "same-origin" },
    });
    assert.equal(sameOrigin(internal), false);
    assert.equal(
      verifyCsrfRequest(internal, { purpose: "password", binding: "user:1", token: null }),
      false,
    );
    assert.equal(
      verifyCsrfRequest(internal, { purpose: "password", binding: "user:1", token: profileToken() }),
      true,
    );
  });

  test("a mismatched real Origin is rejected without a token", () => {
    assert.equal(check({ origin: "https://evil.example" }, null), false);
    assert.equal(check({ origin: "https://other.apps.grok.bot", "sec-fetch-site": "same-site" }, null), false);
  });

  test("a matching Origin still passes without a token", () => {
    assert.equal(check({ origin: APP }, null), true);
  });
});

describe("anonymous nonce cookie", () => {
  test("https requests only trust the __Host- cookie", () => {
    const plain = req({ cookie: `${CSRF_NONCE_COOKIE}=${NONCE}` });
    assert.equal(csrfNonceFromRequest(plain), null);
    const host = req({ cookie: `${CSRF_NONCE_COOKIE_SECURE}=${NONCE}` });
    assert.equal(csrfNonceFromRequest(host), NONCE);
  });

  test("http dev requests accept the plain cookie", () => {
    const dev = req({ cookie: `${CSRF_NONCE_COOKIE}=${NONCE}` }, "http://127.0.0.1:3000/x");
    assert.equal(csrfNonceFromRequest(dev), NONCE);
    assert.equal(csrfNonceFromCookieHeader(`a=b; ${CSRF_NONCE_COOKIE}=${NONCE}`), NONCE);
    assert.equal(csrfNonceFromCookieHeader(`${CSRF_NONCE_COOKIE}=short`), null);
  });

  test("a replayed anonymous token fails with a different or missing nonce cookie", () => {
    const token = createCsrfToken("sign-in", NONCE);
    const headers = { origin: "https://evil.example", "sec-fetch-site": "cross-site" };
    const victim = req({ ...headers, cookie: `${CSRF_NONCE_COOKIE_SECURE}=${OTHER_NONCE}` });
    assert.equal(
      verifyCsrfRequest(victim, {
        purpose: "sign-in",
        binding: csrfNonceFromRequest(victim),
        token,
      }),
      false,
    );
    const noCookie = req(headers);
    assert.equal(
      verifyCsrfRequest(noCookie, {
        purpose: "sign-in",
        binding: csrfNonceFromRequest(noCookie),
        token,
      }),
      false,
    );
    const owner = req({ ...headers, cookie: `${CSRF_NONCE_COOKIE_SECURE}=${NONCE}` });
    assert.equal(
      verifyCsrfRequest(owner, { purpose: "sign-in", binding: csrfNonceFromRequest(owner), token }),
      true,
    );
  });
});

describe("redirect locations", () => {
  test("public hosts keep absolute same-app URLs", () => {
    assert.equal(redirectLocation(req(), "/account?error=origin"), `${APP}/account?error=origin`);
  });

  test("internal hosts get relative same-app paths", () => {
    const internal = new Request("http://web:3000/api/auth/password", {
      headers: { host: "web:3000" },
    });
    assert.equal(redirectLocation(internal, "/account?error=origin"), "/account?error=origin");
    const response = redirectTo(internal, "/account?updated=1");
    assert.equal(response.status, 303);
    assert.equal(response.headers.get("location"), "/account?updated=1");
    const pod = new Request("http://10.0.3.7:3000/x", { headers: { host: "10.0.3.7:3000" } });
    assert.equal(redirectLocation(pod, "/"), "/");
  });

  test("external URLs stay absolute, even from internal hosts", () => {
    const internal = new Request("http://web:3000/x", { headers: { host: "web:3000" } });
    const google = "https://accounts.google.com/o/oauth2/v2/auth?client_id=x";
    assert.equal(redirectLocation(internal, google), google);
    assert.equal(redirectLocation(req(), google), google);
  });

  test("relative output never becomes scheme-relative", () => {
    const internal = new Request("http://web:3000/x", { headers: { host: "web:3000" } });
    const location = redirectLocation(internal, "/.//evil.example/x");
    assert.ok(!location.startsWith("//"), location);
    assert.equal(new URL(location, APP).origin, APP);
  });

  test("classifies hosts", () => {
    assert.equal(isInternalHost(APP_HOST), false);
    assert.equal(isInternalHost("example.com:8080"), false);
    assert.equal(isInternalHost("127.0.0.1:3000"), false);
    assert.equal(isInternalHost("web"), true);
    assert.equal(isInternalHost("app.svc.cluster.local"), true);
    assert.equal(isInternalHost("192.168.1.4"), true);
    assert.equal(isInternalHost("172.20.0.2:3000"), true);
  });
});

describe("auth routes", { concurrency: 1 }, () => {
  async function account(email: string, ip: string) {
    const created = await signUp({
      email,
      password: "correcthorse1",
      confirmPassword: "correcthorse1",
      ip,
    });
    assert.equal(created.ok, true);
    if (!created.ok) throw new Error("sign-up failed");
    return created;
  }

  function passwordForm(
    session: string,
    headers: Record<string, string>,
    fields: Record<string, string>,
  ) {
    return new Request(`http://${APP_HOST}/api/auth/password`, {
      method: "POST",
      headers: {
        ...headers,
        cookie: `${SESSION_COOKIE}=${session}`,
        "content-type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams(fields),
    });
  }

  test("password form posted under no-referrer (Origin null, same-origin) succeeds", async () => {
    const created = await account("csrf-null@example.com", "198.51.100.201");
    const res = await passwordPost(
      passwordForm(created.token, { origin: "null", "sec-fetch-site": "same-origin" }, {
        current: "correcthorse1",
        password: "newhorse12345",
        confirm: "newhorse12345",
      }),
    );
    assert.equal(res.status, 303);
    assert.equal(locationOf(res).searchParams.get("updated"), "1");
    assert.equal(locationOf(res).searchParams.get("error"), null);
  });

  test("password form with no origin headers succeeds with a valid token only", async () => {
    const created = await account("csrf-token@example.com", "198.51.100.202");
    const fields = {
      current: "correcthorse1",
      password: "newhorse12345",
      confirm: "newhorse12345",
    };
    const without = await passwordPost(passwordForm(created.token, {}, fields));
    assert.equal(locationOf(without).searchParams.get("error"), "origin");

    const otherProfile = await passwordPost(
      passwordForm(created.token, {}, {
        ...fields,
        [CSRF_FIELD]: createCsrfToken("password", "user:someone-else"),
      }),
    );
    assert.equal(locationOf(otherProfile).searchParams.get("error"), "origin");

    const withToken = await passwordPost(
      passwordForm(created.token, {}, {
        ...fields,
        [CSRF_FIELD]: createCsrfToken("password", created.profile.id),
      }),
    );
    assert.equal(locationOf(withToken).searchParams.get("updated"), "1");
  });

  test("cross-site password post is rejected without a token", async () => {
    const created = await account("csrf-cross@example.com", "198.51.100.203");
    const res = await passwordPost(
      passwordForm(created.token, { origin: "null", "sec-fetch-site": "cross-site" }, {
        current: "correcthorse1",
        password: "newhorse12345",
        confirm: "newhorse12345",
      }),
    );
    assert.equal(locationOf(res).searchParams.get("error"), "origin");
  });

  test("sign-in: origin failure sets a nonce, and the bound token then works", async () => {
    await account("csrf-signin@example.com", "198.51.100.204");
    const fields = { email: "csrf-signin@example.com", password: "correcthorse1", next: "/cart" };
    const post = (cookie: string, extra: Record<string, string> = {}) =>
      signInPost(
        new Request(`http://${APP_HOST}/api/auth/sign-in`, {
          method: "POST",
          headers: {
            "content-type": "application/x-www-form-urlencoded",
            "x-forwarded-for": "198.51.100.204",
            ...(cookie ? { cookie } : {}),
          },
          body: new URLSearchParams({ ...fields, ...extra }),
        }),
      );

    const first = await post("");
    assert.equal(locationOf(first).searchParams.get("error"), "origin");
    const nonce = readCookie(cookieHeader(first), CSRF_NONCE_COOKIE_SECURE);
    assert.ok(nonce);
    assert.match(cookieHeader(first), /HttpOnly/);
    assert.match(cookieHeader(first), /SameSite=Lax/);
    assert.match(cookieHeader(first), /Secure/);
    assert.equal(readCookie(cookieHeader(first), SESSION_COOKIE), null);

    const token = createCsrfToken("sign-in", nonce);
    const stolen = await post(`${CSRF_NONCE_COOKIE_SECURE}=${OTHER_NONCE}`, { [CSRF_FIELD]: token });
    assert.equal(locationOf(stolen).searchParams.get("error"), "origin");

    const second = await post(`${CSRF_NONCE_COOKIE_SECURE}=${nonce}`, { [CSRF_FIELD]: token });
    assert.equal(second.status, 303);
    assert.equal(locationOf(second).pathname, "/cart");
    assert.ok(readCookie(cookieHeader(second), SESSION_COOKIE));
  });

  test("sign-up accepts Origin null with Sec-Fetch-Site same-origin and rejects cross-site", async () => {
    const post = (email: string, site: string) =>
      signUpPost(
        new Request(`http://${APP_HOST}/api/auth/sign-up`, {
          method: "POST",
          headers: {
            origin: "null",
            "sec-fetch-site": site,
            "content-type": "application/x-www-form-urlencoded",
            "x-forwarded-for": "198.51.100.205",
          },
          body: new URLSearchParams({
            email,
            password: "correcthorse1",
            confirm: "correcthorse1",
            next: "/",
          }),
        }),
      );
    const cross = await post("csrf-signup-x@example.com", "cross-site");
    assert.equal(locationOf(cross).searchParams.get("error"), "origin");
    const ok = await post("csrf-signup@example.com", "same-origin");
    assert.equal(locationOf(ok).searchParams.get("error"), null);
    assert.ok(readCookie(cookieHeader(ok), SESSION_COOKIE));
  });

  test("sign-out accepts a profile-bound token and rejects cross-site without one", async () => {
    const created = await account("csrf-signout@example.com", "198.51.100.206");
    const post = (fields: Record<string, string>) =>
      signOutPost(
        new Request(`http://${APP_HOST}/api/auth/sign-out`, {
          method: "POST",
          headers: {
            origin: "null",
            "sec-fetch-site": "cross-site",
            cookie: `${SESSION_COOKIE}=${created.token}`,
            "content-type": "application/x-www-form-urlencoded",
          },
          body: new URLSearchParams(fields),
        }),
      );
    const rejected = await post({});
    assert.equal(rejected.status, 403);
    assert.ok(await profileForSessionToken(created.token));

    const ok = await post({ [CSRF_FIELD]: createCsrfToken("sign-out", created.profile.id) });
    assert.equal(ok.status, 303);
    assert.equal(await profileForSessionToken(created.token), null);
  });
});
