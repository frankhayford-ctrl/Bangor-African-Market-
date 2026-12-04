import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { statusLabel } from "./format";
import {
  buildOrderTracker,
  CANCELLED_AFTER_ACCEPT,
  CANCELLED_WITHOUT_ACCEPT,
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
        const model = buildOrderTracker({ status, fulfillment });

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

  test("each recorded step shows its own time, and a missing step stays blank", () => {
    const accepted = "2026-12-04T15:10:00.000Z";
    const ready = "2026-12-04T15:40:00.000Z";
    const model = buildOrderTracker({
      status: "ready",
      fulfillment: "delivery",
      events: { pending: CREATED, accepted, ready },
    });
    assert.equal(model.steps[0]?.reachedAt, CREATED);
    assert.equal(model.steps[1]?.state, "complete");
    assert.equal(model.steps[1]?.reachedAt, accepted);
    assert.equal(model.steps[2]?.state, "current");
    assert.equal(model.steps[2]?.reachedAt, ready);
    assert.ok(model.steps.slice(3).every((step) => step.reachedAt === null));
  });

  test("an older order keeps later steps done without inventing a time", () => {
    const model = buildOrderTracker({
      status: "delivered",
      fulfillment: "delivery",
      events: { pending: CREATED },
    });
    assert.equal(model.steps[0]?.reachedAt, CREATED);
    assert.equal(model.steps[0]?.state, "complete");
    assert.equal(model.steps.find((step) => step.status === "delivered")?.state, "current");
    assert.equal(model.steps.find((step) => step.status === "delivered")?.reachedAt, null);
    assert.equal(model.steps.find((step) => step.status === "accepted")?.state, "complete");
    assert.equal(model.steps.find((step) => step.status === "accepted")?.reachedAt, null);
  });

  test("a status from the other branch does not light a step", () => {
    const model = buildOrderTracker({
      status: "picked_up",
      fulfillment: "delivery",
    });
    assert.equal(model.cancelled, false);
    assert.ok(model.steps.every((step) => step.state === "upcoming"));
    assert.ok(model.steps.every((step) => step.reachedAt === null));
  });

  test("cancelled keeps a saved reason and the steps that were reached", () => {
    const model = buildOrderTracker({
      status: "cancelled",
      fulfillment: "pickup",
      rejectReason: "  Out of stock  ",
      events: { pending: CREATED, accepted: UPDATED, cancelled: UPDATED },
    });
    assert.equal(model.cancelled, true);
    assert.equal(model.cancelledDetail, "Out of stock");
    assert.equal(model.cancelledAt, UPDATED);
    assert.equal(model.steps[0]?.state, "complete");
    assert.equal(model.steps[0]?.reachedAt, CREATED);
    assert.equal(model.steps[1]?.state, "complete");
    assert.equal(model.steps[1]?.reachedAt, UPDATED);
    assert.ok(model.steps.slice(2).every((step) => step.state === "upcoming"));
    assert.equal(
      model.steps.some((step) => step.status === "out_for_delivery"),
      false,
    );
  });

  test("a reject from pending with no reason says the store did not accept it", () => {
    for (const reason of ["", "   ", null, undefined]) {
      const model = buildOrderTracker({
        status: "cancelled",
        fulfillment: "delivery",
        rejectReason: reason,
        events: { pending: CREATED, cancelled: UPDATED },
      });
      assert.equal(model.cancelledDetail, CANCELLED_WITHOUT_ACCEPT);
      assert.deepEqual(
        model.steps.map((step) => step.status),
        DELIVERY,
      );
      assert.equal(model.steps[0]?.state, "complete");
      assert.ok(model.steps.slice(1).every((step) => step.state === "upcoming"));
    }
  });

  test("a cancel after accept with no reason says the store cancelled it", () => {
    const model = buildOrderTracker({
      status: "cancelled",
      fulfillment: "pickup",
      rejectReason: "  ",
      events: { pending: CREATED, accepted: UPDATED, cancelled: UPDATED },
    });
    assert.equal(model.cancelledDetail, CANCELLED_AFTER_ACCEPT);
    assert.equal(model.steps.find((step) => step.status === "accepted")?.state, "complete");
  });

  test("a saved reason wins over both cancel sentences", () => {
    const model = buildOrderTracker({
      status: "cancelled",
      fulfillment: "delivery",
      rejectReason: "Item unavailable",
      events: { pending: CREATED, accepted: UPDATED, cancelled: UPDATED },
    });
    assert.equal(model.cancelledDetail, "Item unavailable");
  });

  test("blank times are left off", () => {
    const model = buildOrderTracker({
      status: "accepted",
      fulfillment: "pickup",
      events: { pending: "not-a-date", accepted: "" },
    });
    assert.equal(model.steps[0]?.reachedAt, null);
    assert.equal(model.steps[1]?.reachedAt, null);
    assert.equal(model.steps[1]?.state, "current");
  });

  test("a saved order becomes the same tracker the pages render", () => {
    const model = trackerForOrder(
      {
        id: "7",
        status: "out_for_delivery",
        fulfillment_type: "delivery",
        payment_status: "confirmed",
        reject_reason: "",
        created_at: new Date(CREATED),
        updated_at: UPDATED,
      },
      { pending: CREATED, out_for_delivery: UPDATED },
    );
    assert.equal(model.steps.find((step) => step.state === "current")?.status, "out_for_delivery");
    assert.equal(model.steps[0]?.reachedAt, CREATED);
    assert.equal(
      model.steps.find((step) => step.status === "out_for_delivery")?.reachedAt,
      UPDATED,
    );
  });

  test("progress snapshots stay plain data the poll can trust", () => {
    const snapshot = orderProgressSnapshot(
      {
        id: "12",
        status: "cancelled",
        fulfillment_type: "pickup",
        payment_status: "unpaid",
        reject_reason: "  Item unavailable  ",
        created_at: new Date(CREATED),
        updated_at: UPDATED,
      },
      { pending: CREATED, cancelled: "not-a-date" },
    );
    assert.equal(snapshot.id, 12);
    assert.equal(snapshot.rejectReason, "Item unavailable");
    assert.equal(snapshot.createdAt, CREATED);
    assert.equal(snapshot.updatedAt, UPDATED);
    assert.deepEqual(snapshot.events, { pending: CREATED });
    assert.equal(isOrderProgressSnapshot(snapshot), true);
    assert.equal(isOrderProgressSnapshot({ ...snapshot, status: "void" }), false);
    assert.equal(isOrderProgressSnapshot({ ...snapshot, id: 1.5 }), false);
    assert.equal(isOrderProgressSnapshot({ ...snapshot, events: { nope: CREATED } }), false);
    assert.equal(isOrderProgressSnapshot(null), false);
  });
});
