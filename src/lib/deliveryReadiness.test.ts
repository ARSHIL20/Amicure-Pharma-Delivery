import test from "node:test";
import assert from "node:assert/strict";
import {
  getNextUnverifiedStop,
  getReadinessBadge,
  isHandoverAllowed,
  isPickupAllowed,
  parseReadinessState,
  shouldAcceptPolledDelivery,
  validateCustomerOtp,
  validatePickupCode,
  type ActiveDelivery,
} from "./deliveryReadiness.ts";

const baseDelivery: ActiveDelivery = {
  deliveryId: "del-1",
  orderId: "ord-1234567890",
  state: "AT_PHARMACY",
  readinessState: "READY_FOR_PICKUP",
  readinessRevision: 2,
  packageCount: 2,
  handlingInstructions: "Keep refrigerated",
  holdReasonCategory: null,
  version: 3,
  dropZone: "211001",
  dropInstructions: null,
  codAmountPaise: 0,
  customerOtpLocked: false,
  stops: [
    { stopIndex: 0, storeName: "Store 0", pickupZone: "211001", pickupVerified: true },
    { stopIndex: 3, storeName: "Store 3", pickupZone: "211001", pickupVerified: false },
    { stopIndex: 1, storeName: "Store 1", pickupZone: "211001", pickupVerified: false },
  ],
};

test("D3: parseReadinessState handles known, missing, null, and unexpected values", () => {
  assert.equal(parseReadinessState("PREPARING"), "PREPARING");
  assert.equal(parseReadinessState("READY_FOR_PICKUP"), "READY_FOR_PICKUP");
  assert.equal(parseReadinessState("ON_HOLD"), "ON_HOLD");
  assert.equal(parseReadinessState("DELAYED"), "DELAYED");
  assert.equal(parseReadinessState("CANCELLED"), "CANCELLED");
  assert.equal(parseReadinessState(undefined), "UNKNOWN");
  assert.equal(parseReadinessState(null), "UNKNOWN");
  assert.equal(parseReadinessState("UNEXPECTED_STATE"), "UNKNOWN");
  assert.equal(parseReadinessState(123), "UNKNOWN");
  assert.equal(getReadinessBadge("UNKNOWN").label, "Unknown readiness");
});

test("D4: getNextUnverifiedStop picks lowest unverified stopIndex without mutating", () => {
  const next = getNextUnverifiedStop(baseDelivery.stops);
  assert.equal(next?.stopIndex, 1);
  assert.equal(baseDelivery.stops?.[1]?.stopIndex, 3);
});

test("D4: validatePickupCode enforces trimmed 4-12 chars", () => {
  assert.equal(validatePickupCode("   ").valid, false);
  assert.equal(validatePickupCode("a").valid, false);
  assert.equal(validatePickupCode("abc").valid, false);
  assert.equal(validatePickupCode("1234567890123").valid, false);
  assert.deepEqual(validatePickupCode("  AB12  "), { valid: true, code: "AB12" });
  assert.deepEqual(validatePickupCode("123456789012"), { valid: true, code: "123456789012" });
});

test("D4: validateCustomerOtp enforces 6 digits and preserves leading zeros", () => {
  assert.equal(validateCustomerOtp("12345").valid, false);
  assert.equal(validateCustomerOtp("1234567").valid, false);
  assert.equal(validateCustomerOtp("12a456").valid, false);
  assert.deepEqual(validateCustomerOtp("012345"), { valid: true, otp: "012345" });
});

test("D3/D4: pickup and handover gates respect readiness, stops, and locks", () => {
  assert.equal(isPickupAllowed(baseDelivery), true);
  assert.equal(isPickupAllowed({ ...baseDelivery, readinessState: "ON_HOLD" }), false);
  assert.equal(isPickupAllowed({ ...baseDelivery, readinessState: "UNKNOWN" }), false);

  const atCustomer: ActiveDelivery = {
    ...baseDelivery,
    state: "AT_CUSTOMER",
    stops: baseDelivery.stops?.map((s) => ({ ...s, pickupVerified: true })),
  };
  assert.equal(isHandoverAllowed(atCustomer), true);
  assert.equal(isHandoverAllowed({ ...atCustomer, customerOtpLocked: true }), false);
  assert.equal(isHandoverAllowed({ ...atCustomer, readinessState: "ON_HOLD" }), false);
  assert.equal(isHandoverAllowed({ ...atCustomer, readinessState: "CANCELLED" }), false);
  assert.equal(isHandoverAllowed({ ...atCustomer, readinessState: undefined }), false);
});

test("D5: shouldAcceptPolledDelivery rejects stale version or readinessRevision", () => {
  assert.equal(shouldAcceptPolledDelivery(baseDelivery, { ...baseDelivery, version: 2 }), false);
  assert.equal(
    shouldAcceptPolledDelivery(baseDelivery, { ...baseDelivery, version: 3, readinessRevision: 1 }),
    false
  );
  assert.equal(
    shouldAcceptPolledDelivery(baseDelivery, { ...baseDelivery, version: 3, readinessRevision: 3 }),
    true
  );
});
