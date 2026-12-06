import { describe, expect, it } from "vitest";
import { idempotencyRequest, requestFingerprint } from "../src/lib/idempotency.js";

describe("requestFingerprint", () => {
  it("is stable when object keys are reordered", () => {
    expect(
      requestFingerprint("POST", "/api/pos/orders", {
        customerId: "c1",
        items: [{ productId: "p1", qty: 2 }],
      }),
    ).toBe(
      requestFingerprint("POST", "/api/pos/orders", {
        items: [{ qty: 2, productId: "p1" }],
        customerId: "c1",
      }),
    );
  });

  it("changes when the payload changes", () => {
    expect(requestFingerprint("POST", "/api/pos/orders", { qty: 1 })).not.toBe(
      requestFingerprint("POST", "/api/pos/orders", { qty: 2 }),
    );
  });

  it("changes when the route changes", () => {
    expect(requestFingerprint("POST", "/api/pos/orders", { qty: 1 })).not.toBe(
      requestFingerprint("POST", "/api/pos/orders/void", { qty: 1 }),
    );
  });
});

describe("idempotencyRequest", () => {
  it("returns null when the header is absent", () => {
    expect(idempotencyRequest({}, "POST", "/api/pos/orders", {})).toBeNull();
  });

  it("extracts the key and fingerprint", () => {
    const context = idempotencyRequest(
      { "idempotency-key": "8e03978e-40d5-43e8-bc93-6894a57f9324" },
      "POST",
      "/api/pos/orders",
      { qty: 1 },
    );

    expect(context?.key).toBe("8e03978e-40d5-43e8-bc93-6894a57f9324");
    expect(context?.fingerprint).toHaveLength(64);
  });

  it("uses the first value when the header is repeated", () => {
    const context = idempotencyRequest(
      { "idempotency-key": ["first", "second"] },
      "POST",
      "/api/pos/orders",
      {},
    );

    expect(context?.key).toBe("first");
  });

  it("rejects empty, overlong, and control-character keys", () => {
    expect(() => idempotencyRequest({ "idempotency-key": "" }, "POST", "/x", {})).toThrow(
      "Idempotency-Key",
    );
    expect(() =>
      idempotencyRequest({ "idempotency-key": "x".repeat(256) }, "POST", "/x", {}),
    ).toThrow("Idempotency-Key");
    expect(() =>
      idempotencyRequest({ "idempotency-key": "bad\nkey" }, "POST", "/x", {}),
    ).toThrow("Idempotency-Key");
  });
});
