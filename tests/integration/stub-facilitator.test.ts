import { describe, expect, it } from "vitest";
import { createStubFacilitator } from "./stub-facilitator";

const requirements = {
  scheme: "exact",
  network: "hedera:testnet",
  asset: "0.0.429274",
  amount: "10000",
  payTo: "0.0.7",
  maxTimeoutSeconds: 60,
  extra: {},
};

const body = (
  overrides: { accepted?: Record<string, unknown>; payload?: Record<string, unknown> } = {},
) =>
  JSON.stringify({
    x402Version: 2,
    paymentPayload: {
      x402Version: 2,
      accepted: overrides.accepted ?? requirements,
      payload: overrides.payload ?? { payer: "0.0.9", tx: "signed-1" },
    },
    paymentRequirements: requirements,
  });

const post = (stub: ReturnType<typeof createStubFacilitator>, path: string, payload: string) =>
  stub.fetch(`${stub.baseUrl}${path}`, { method: "POST", body: payload });

describe("stub facilitator", () => {
  it("advertises the exact scheme on Hedera Testnet", async () => {
    const stub = createStubFacilitator();
    const response = await stub.fetch(`${stub.baseUrl}/supported`);
    expect(await response.json()).toMatchObject({
      kinds: [{ scheme: "exact", network: "hedera:testnet" }],
    });
  });

  it("verifies a matching payment and settles it once", async () => {
    const stub = createStubFacilitator();
    expect(await (await post(stub, "/verify", body())).json()).toMatchObject({
      isValid: true,
      payer: "0.0.9",
    });
    const settled = await (await post(stub, "/settle", body())).json();
    expect(settled).toMatchObject({ success: true, amount: "10000", network: "hedera:testnet" });
    expect(stub.settlements).toHaveLength(1);
    expect(stub.settlements[0]).toMatchObject({ payTo: "0.0.7", payer: "0.0.9" });
  });

  it("rejects a payment whose accepted terms differ from the requirements (stale payTo)", async () => {
    const stub = createStubFacilitator();
    const stale = { ...requirements, payTo: "0.0.10091279" };
    expect(await (await post(stub, "/verify", body({ accepted: stale }))).json()).toMatchObject({
      isValid: false,
      invalidReason: "payment_requirements_mismatch",
    });
  });

  it("refuses to settle the same payload twice, so a replay cannot pay twice", async () => {
    const stub = createStubFacilitator();
    await post(stub, "/settle", body());
    const second = await post(stub, "/settle", body());
    expect(second.status).toBe(400);
    expect(await second.json()).toMatchObject({
      success: false,
      errorReason: "duplicate_settlement",
    });
    expect(stub.settlements).toHaveLength(1);
  });

  it("can fail verification before anything reaches the chain", async () => {
    const stub = createStubFacilitator();
    stub.mode = "verify_invalid";
    expect(await (await post(stub, "/verify", body())).json()).toMatchObject({
      isValid: false,
      invalidReason: "invalid_exact_hedera_payload_preflight_failed",
    });
    expect(stub.settlements).toHaveLength(0);
  });

  it("can fail settlement without recording a payment", async () => {
    const stub = createStubFacilitator();
    stub.mode = "settle_fail";
    const response = await post(stub, "/settle", body());
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ success: false });
    expect(stub.settlements).toHaveLength(0);
  });

  it("answers 503 on every route during an outage", async () => {
    const stub = createStubFacilitator();
    stub.mode = "down";
    for (const [path, method] of [
      ["/supported", "GET"],
      ["/verify", "POST"],
      ["/settle", "POST"],
    ] as const) {
      const response = await stub.fetch(`${stub.baseUrl}${path}`, {
        method,
        body: method === "POST" ? body() : undefined,
      });
      expect(response.status).toBe(503);
    }
  });

  it("holds settlements until resumed, to race concurrent buyers", async () => {
    const stub = createStubFacilitator();
    const resume = stub.pauseSettlements();
    const pending = post(stub, "/settle", body());
    await Promise.resolve();
    expect(stub.settlements).toHaveLength(0);
    resume();
    expect((await pending).status).toBe(200);
    expect(stub.settlements).toHaveLength(1);
  });

  it("rejects malformed requests and unknown routes or hosts", async () => {
    const stub = createStubFacilitator();
    expect((await post(stub, "/verify", "not json")).status).toBe(400);
    expect((await post(stub, "/verify", JSON.stringify({ x402Version: 2 }))).status).toBe(400);
    expect((await stub.fetch(`${stub.baseUrl}/nope`)).status).toBe(404);
    expect(
      (await stub.fetch("http://other.example/verify", { method: "POST", body: body() })).status,
    ).toBe(502);
  });
});
