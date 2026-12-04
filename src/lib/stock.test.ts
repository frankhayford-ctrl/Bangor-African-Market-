import assert from "node:assert/strict";
import { test } from "node:test";
import {
  MAX_STOCK,
  nextStock,
  parseStockAdjustment,
  parseWholeUnits,
  stockIssueForLine,
} from "./stock";

const REQUEST = "request-id-1001";

test("whole units reject fractions, blanks, and negatives", () => {
  assert.equal(parseWholeUnits(0), 0);
  assert.equal(parseWholeUnits(12), 12);
  assert.equal(parseWholeUnits("8"), 8);
  assert.equal(parseWholeUnits("0"), 0);
  assert.equal(parseWholeUnits(1.5), null);
  assert.equal(parseWholeUnits("1.5"), null);
  assert.equal(parseWholeUnits(-3), null);
  assert.equal(parseWholeUnits("-3"), null);
  assert.equal(parseWholeUnits("02"), null);
  assert.equal(parseWholeUnits(""), null);
  assert.equal(parseWholeUnits(true), null);
  assert.equal(parseWholeUnits(null), null);
});

test("stock adjustments require a whole quantity and a request id", () => {
  const ok = parseStockAdjustment({
    productId: 4,
    action: "add",
    quantity: 2,
    requestId: REQUEST,
  });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.deepEqual(ok.value, {
      productId: 4,
      action: "add",
      quantity: 2,
      requestId: REQUEST,
    });
  }

  assert.equal(
    parseStockAdjustment({
      productId: 4,
      action: "remove",
      quantity: 0,
      requestId: REQUEST,
    }).ok,
    false,
  );
  assert.equal(
    parseStockAdjustment({
      productId: 4,
      action: "set",
      quantity: 0,
      requestId: REQUEST,
    }).ok,
    true,
  );
  assert.equal(
    parseStockAdjustment({
      productId: 4,
      action: "add",
      quantity: 1.2,
      requestId: REQUEST,
    }).ok,
    false,
  );
  assert.equal(
    parseStockAdjustment({
      productId: 0,
      action: "set",
      quantity: 1,
      requestId: REQUEST,
    }).ok,
    false,
  );
  assert.equal(
    parseStockAdjustment({
      productId: 4,
      action: "set",
      quantity: 3,
      requestId: "short",
    }).ok,
    false,
  );
  assert.equal(
    parseStockAdjustment({
      productId: 4,
      action: "drop",
      quantity: 3,
      requestId: REQUEST,
    }).ok,
    false,
  );
});

test("next stock never goes negative or past the cap", () => {
  assert.deepEqual(nextStock(5, "add", 2), { ok: true, stock: 7 });
  assert.deepEqual(nextStock(5, "remove", 5), { ok: true, stock: 0 });
  assert.equal(nextStock(5, "remove", 6).ok, false);
  assert.deepEqual(nextStock(5, "set", 0), { ok: true, stock: 0 });
  assert.equal(nextStock(MAX_STOCK, "add", 1).ok, false);
  assert.equal(nextStock(1, "set", MAX_STOCK).ok, true);
});

test("shoppers hear when a line exceeds what is on the shelf", () => {
  assert.equal(stockIssueForLine("Egusi", 1, 4, true), null);
  assert.equal(stockIssueForLine("Egusi", 1, 0, true), "Egusi is out of stock");
  assert.equal(stockIssueForLine("Egusi", 3, 2, true), "Egusi: only 2 available");
  assert.equal(
    stockIssueForLine("Egusi", 1, 4, false),
    "Egusi is no longer available",
  );
});
