import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { statusLabel } from "./format";
import {
  buildOrderTracker,
  fulfillmentSteps,
  isOrderProgressSnapshot,
  orderProgressSnapshot,
  trackerForOrder,
} from "./tracker";
import type { FulfillmentType, OrderStatus } from "./types";

const CREATED = "2026-12-04T15:00:00.000Z";
const UPDATED = "2026-12-04T16:30:00.000Z";

const PICKUP: OrderStatus[] = [
  "pending",
  "accepted",
  "ready",
  "ready_for_pickup",
  "picked_up",
];

const DELIVERY: OrderStatus[] = [
  "pending",
  "accepted",
  "ready",
  "out_for_delivery",
  "delivered",
];

describe("order tracker", () => {
  test("pickup and delivery branch after Ready", () => {
    assert.deepEqual(fulfillmentSteps("pickup"), PICKUP);
    assert.deepEqual(fulfillmentSteps("delivery"), DELIVERY);
    assert.deepEqual(fulfillmentSteps("pickup").slice(0, 3), [
      "pending",
      "accepted",
      "ready",
    ]);
    assert.equal(
      fulfillmentSteps("pickup").includes("out_for_delivery"),
      false,
    );
    assert.equal(fulfillmentSteps("delivery").includes("picked_up"), false);
  });

  for (const fulfillment of ["pickup", "delivery"] as const) {
    const path = fulfillment === "pickup" ? PICKUP : DELIVERY;
    for (const [index, status] of path.entries()) {
      test(`${fulfillment} highlights ${status} and leaves the other branch out`, () => {
        const model = buildOrderTracker({
          status,
          fulfillment,
          createdAt: CREATED,
          updatedAt: UPDATED,
        });

        assert.equal(model.cancelled, false);
        assert.equal(model.cancelledDetail, null);
        assert.equal(model.cancelledAt, null);
        assert.deepEqual(
          model.steps.map((step) => step.status),
          path,
        );
        assert.deepEqual(
          model.steps.map((step) => step.label),
          path.map((step) => statusLabel(step)),
        );
        assert.deepEqual(
          model.steps.map((step) => step.state),
          path.map((_, stepIndex) => {
            if (stepIndex < index) return "complete";
            if (stepIndex === index) return "current";
            return "upcoming";
          }),
        );

        const other: FulfillmentType =
          fulfillment === "pickup" ? "delivery" : "pickup";
        for (const foreign of fulfillmentSteps(other)) {
          if (path.includes(foreign)) continue;
          assert.equal(
            model.steps.some((step) => step.status === foreign),
            false,
            foreign,
          );
        }
      });
    }
  }

  test("pending shows when the order was placed, not the later write", () => {
    const model = buildOrderTracker({
      status: "pending",
      fulfillment: "pickup",
      createdAt: CREATED,
      updatedAt: UPDATED,
    });
    assert.equal(model.steps[0]?.state, "current");
    assert.equal(model.steps[0]?.reachedAt, CREATED);
    assert.ok(model.steps.slice(1).every((step) => step.reachedAt === null));
  });

  test("only Pending and the current step carry a time", () => {
    const model = buildOrderTracker({
      status: "ready",
      fulfillment: "delivery",
      createdAt: CREATED,
      updatedAt: UPDATED,
    });
    assert.equal(model.steps[0]?.reachedAt, CREATED);
    assert.equal(model.steps[1]?.state, "complete");
    assert.equal(model.steps[1]?.reachedAt, null);
    assert.equal(model.steps[2]?.state, "current");
    assert.equal(model.steps[2]?.reachedAt, UPDATED);
    assert.ok(model.steps.slice(3).every((step) => step.reachedAt === null));
  });

  test("a status from the other branch does not light a step", () => {
    const model = buildOrderTracker({
      status: "picked_up",
      fulfillment: "delivery",
      createdAt: CREATED,
      updatedAt: UPDATED,
    });
    assert.equal(model.cancelled, false);
    assert.ok(model.steps.every((step) => step.state === "upcoming"));
    assert.ok(model.steps.every((step) => step.reachedAt === null));
  });

  test("cancelled stops the pickup path and keeps the reason", () => {
    const model = buildOrderTracker({
      status: "cancelled",
      fulfillment: "pickup",
      createdAt: CREATED,
      updatedAt: UPDATED,
      rejectReason: "  Out of stock  ",
    });
    assert.equal(model.cancelled, true);
    assert.equal(model.cancelledDetail, "Out of stock");
    assert.equal(model.cancelledAt, UPDATED);
    assert.deepEqual(
      model.steps.map((step) => step.status),
      PICKUP,
    );
    assert.ok(model.steps.every((step) => step.state === "upcoming"));
    assert.ok(model.steps.every((step) => step.reachedAt === null));
    assert.equal(
      model.steps.some((step) => step.status === "out_for_delivery"),
      false,
    );
  });

  test("cancelled delivery without a reason uses the fallback", () => {
    for (const reason of ["", "   ", null, undefined]) {
      const model = buildOrderTracker({
        status: "cancelled",
        fulfillment: "delivery",
        createdAt: CREATED,
        updatedAt: UPDATED,
        rejectReason: reason,
      });
      assert.equal(model.cancelledDetail, "The store did not accept this order.");
      assert.deepEqual(
        model.steps.map((step) => step.status),
        DELIVERY,
      );
      assert.ok(model.steps.every((step) => step.state === "upcoming"));
    }
  });

  test("blank times are left off", () => {
    const model = buildOrderTracker({
      status: "accepted",
      fulfillment: "pickup",
      createdAt: "not-a-date",
      updatedAt: "",
    });
    assert.equal(model.steps[0]?.reachedAt, null);
    assert.equal(model.steps[1]?.reachedAt, null);
    assert.equal(model.steps[1]?.state, "current");
  });

  test("a saved order becomes the same tracker the pages render", () => {
    const model = trackerForOrder({
      id: "7",
      status: "out_for_delivery",
      fulfillment_type: "delivery",
      payment_status: "confirmed",
      reject_reason: "",
      created_at: new Date(CREATED),
      updated_at: UPDATED,
    });
    assert.equal(model.steps.find((step) => step.state === "current")?.status, "out_for_delivery");
    assert.equal(model.steps[0]?.reachedAt, CREATED);
    assert.equal(
      model.steps.find((step) => step.status === "out_for_delivery")?.reachedAt,
      UPDATED,
    );
  });

  test("progress snapshots stay plain data the poll can trust", () => {
    const snapshot = orderProgressSnapshot({
      id: "12",
      status: "cancelled",
      fulfillment_type: "pickup",
      payment_status: "unpaid",
      reject_reason: "  Item unavailable  ",
      created_at: new Date(CREATED),
      updated_at: UPDATED,
    });
    assert.equal(snapshot.id, 12);
    assert.equal(snapshot.rejectReason, "Item unavailable");
    assert.equal(snapshot.createdAt, CREATED);
    assert.equal(snapshot.updatedAt, UPDATED);
    assert.equal(isOrderProgressSnapshot(snapshot), true);
    assert.equal(isOrderProgressSnapshot({ ...snapshot, status: "void" }), false);
    assert.equal(isOrderProgressSnapshot({ ...snapshot, id: 1.5 }), false);
    assert.equal(isOrderProgressSnapshot(null), false);
  });
});
