import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { cookieSecure, externalOrigin, sameOrigin } from "./auth-http";

const APP_HOST = "bangor-market.apps.grok.bot";

function appRequest(
  headers: Record<string, string> = {},
  url = `http://${APP_HOST}/api/auth/password`,
): Request {
  return new Request(url, { headers });
}

describe("published app host", () => {
  test("missing x-forwarded-proto still uses https for an http request url", () => {
    const request = appRequest({ origin: `https://${APP_HOST}` });
    assert.equal(externalOrigin(request), `https://${APP_HOST}`);
    assert.equal(cookieSecure(request), true);
    assert.equal(sameOrigin(request), true);
  });

  test("x-forwarded-proto http does not downgrade the app host", () => {
    const request = appRequest({
      origin: `https://${APP_HOST}`,
      "x-forwarded-proto": "http",
    });
    assert.equal(externalOrigin(request), `https://${APP_HOST}`);
    assert.equal(cookieSecure(request), true);
    assert.equal(sameOrigin(request), true);
  });

  test("x-forwarded-proto https stays https", () => {
    const request = appRequest({
      origin: `https://${APP_HOST}`,
      "x-forwarded-proto": "https",
    });
    assert.equal(externalOrigin(request), `https://${APP_HOST}`);
    assert.equal(cookieSecure(request), true);
    assert.equal(sameOrigin(request), true);
  });

  test("matches the app host when only the host header case differs", () => {
    const request = new Request("http://127.0.0.1/api/auth/password", {
      headers: {
        host: "Bangor-Market.Apps.Grok.Bot",
        origin: `https://${APP_HOST}`,
        "x-forwarded-proto": "http",
      },
    });
    assert.equal(externalOrigin(request), "https://Bangor-Market.Apps.Grok.Bot");
    assert.equal(cookieSecure(request), true);
    assert.equal(sameOrigin(request), true);
  });

  test("rejects cross-site requests and mismatched origins", () => {
    assert.equal(
      sameOrigin(
        appRequest({
          origin: `https://${APP_HOST}`,
          "sec-fetch-site": "cross-site",
        }),
      ),
      false,
    );
    assert.equal(sameOrigin(appRequest({ origin: "https://evil.example" })), false);
    assert.equal(sameOrigin(appRequest({ origin: "https://other.apps.grok.bot" })), false);
    assert.equal(sameOrigin(appRequest({ origin: `http://${APP_HOST}` })), false);
    assert.equal(sameOrigin(appRequest()), false);
  });
});

describe("other hosts", () => {
  test("localhost keeps http when the proxy does not say https", () => {
    const request = new Request("http://127.0.0.1:3000/api/auth/password", {
      headers: { origin: "http://127.0.0.1:3000" },
    });
    assert.equal(externalOrigin(request), "http://127.0.0.1:3000");
    assert.equal(cookieSecure(request), false);
    assert.equal(sameOrigin(request), true);

    const forwardedHttp = new Request("http://localhost:3000/api/auth/password", {
      headers: {
        origin: "http://localhost:3000",
        "x-forwarded-proto": "http",
      },
    });
    assert.equal(externalOrigin(forwardedHttp), "http://localhost:3000");
    assert.equal(cookieSecure(forwardedHttp), false);
    assert.equal(sameOrigin(forwardedHttp), true);
  });

  test("an explicit https proxy proto is honored for other hosts", () => {
    const request = new Request("http://127.0.0.1:3000/api/auth/password", {
      headers: {
        origin: "https://127.0.0.1:3000",
        "x-forwarded-proto": "https",
      },
    });
    assert.equal(externalOrigin(request), "https://127.0.0.1:3000");
    assert.equal(cookieSecure(request), true);
    assert.equal(sameOrigin(request), true);
  });

  test("a lookalike host is not treated as a published app", () => {
    const request = new Request("http://notapps.grok.bot/api/auth/password", {
      headers: {
        origin: "http://notapps.grok.bot",
        "x-forwarded-proto": "http",
      },
    });
    assert.equal(externalOrigin(request), "http://notapps.grok.bot");
    assert.equal(cookieSecure(request), false);
    assert.equal(sameOrigin(request), true);
  });
});
