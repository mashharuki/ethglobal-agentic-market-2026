import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Issuer } from "../../apps/api/src/authors/issuer";
import { createApp } from "../../apps/api/src/worker";
import { createFakeD1 } from "../unit/api/d1-fake";

const address = "0x0000000000000000000000000000000000000011" as const;
const signature = "0x1234" as const;
function setup() {
  const db = createFakeD1();
  let nonce = 0;
  const issuer = {
    available: vi.fn(async () => true),
    identity: vi.fn<Issuer["identity"]>(async () => ({ wallet: address, accountId: "0.0.123" })),
    prepare: vi.fn(async () => ({ raw: signature, nonce: nonce++, signer: address })),
    settle: vi.fn<Issuer["settle"]>(async () => ({ status: "ok", resolver: address })),
    verified: vi.fn(async () => true),
  };
  const app = createApp({ issuer, verifyAuthor: async (id) => ({ authorId: id }) });
  const call = (id: string, body?: unknown, path = "/api/me/registration") =>
    app.request(
      path,
      {
        method: body === undefined ? "GET" : "POST",
        headers: id ? { authorization: "Bearer " + id, "content-type": "application/json" } : {},
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      },
      { DB: db },
    );
  return { db, issuer, call };
}
describe("self-service author onboarding", () => {
  let kit: ReturnType<typeof setup>;
  beforeEach(() => {
    kit = setup();
  });
  const start = { label: "Writer", agentId: "91", signature: "0x" + "1".repeat(130) },
    advance = { action: "advance" };
  it("authenticates, normalizes, validates identity, reserves names and resumes without signing twice", async () => {
    const { call, issuer } = kit;
    expect((await call("", start)).status).toBe(401);
    expect((await call("u", { ...start, label: "bad.eth" })).status).toBe(400);
    issuer.identity.mockImplementationOnce(async () => null);
    expect((await call("u", start)).status).toBe(422);
    await call("u", start);
    expect((await call("u", start)).status).toBe(202);
    expect(await (await call("u")).json()).toEqual({
      name: "writer.fetchdog.eth",
      stage: "resolver",
    });
    expect((await call("other", start)).status).toBe(409);
    expect((await call("other", advance)).status).toBe(404);
    await call("u", advance);
    issuer.settle.mockResolvedValueOnce({ status: "pending" });
    await call("u", advance);
    expect(issuer.prepare).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 5; i++) await call("u", advance);
    issuer.verified.mockResolvedValueOnce(false);
    expect((await call("u", advance)).status).toBe(202);
    expect(await (await call("u", undefined, "/api/me")).json()).toMatchObject({
      registered: false,
    });
    expect(await (await call("u", advance)).json()).toEqual({
      stage: "ready",
      name: "writer.fetchdog.eth",
    });
    expect(await (await call("u", undefined, "/api/me")).json()).toMatchObject({
      registered: true,
      payToAccountId: "0.0.123",
    });
    expect((await call("u", advance)).status).toBe(200);
  });
  it("never broadcasts competing signed requests with an already consumed issuer nonce", async () => {
    const { call, issuer, db } = kit;
    await call("one", start);
    await call("two", { ...start, label: "second", agentId: "92" });
    await call("one", advance);
    await call("one", advance);
    issuer.prepare.mockResolvedValueOnce({ raw: signature, nonce: 0, signer: address });
    await call("two", advance);
    expect(
      await db.prepare("SELECT raw_tx FROM author_registrations WHERE author_id='two'").first(),
    ).toEqual({ raw_tx: null });
    expect(issuer.settle).toHaveBeenCalledTimes(1);
    await call("two", advance);
    issuer.settle.mockResolvedValueOnce({ status: "reverted" });
    expect((await call("two", advance)).status).toBe(503);
    expect(
      await db.prepare("SELECT paused FROM author_registrations WHERE author_id='two'").first(),
    ).toEqual({ paused: 1 });
    await call("two", advance);
    expect(
      await db.prepare("SELECT paused FROM author_registrations WHERE author_id='two'").first(),
    ).toEqual({ paused: 0 });
  });
  it("holds a name before the wallet pays fees and releases expired holds", async () => {
    const { call, db } = kit;
    const reserve = { action: "reserve", label: "writer" };
    expect(await (await call("one", reserve)).json()).toMatchObject({ stage: "held" });
    expect((await call("one", reserve)).status).toBe(200);
    expect((await call("two", reserve)).status).toBe(409);
    expect((await call("two", start)).status).toBe(409);
    await db.prepare("UPDATE author_name_holds SET expires_at=0").run();
    expect((await call("two", reserve)).status).toBe(200);
    expect((await call("one", start)).status).toBe(409);
    expect((await call("two", start)).status).toBe(202);
  });
  it("rejects occupied chain names and never overwrites one acquired during issuance", async () => {
    const { call, issuer } = kit;
    issuer.available.mockResolvedValueOnce(false);
    expect((await call("u", start)).status).toBe(409);
    await call("u", start);
    await call("u", advance);
    await call("u", advance);
    issuer.available.mockResolvedValueOnce(false);
    expect((await call("u", advance)).status).toBe(409);
    expect(issuer.prepare).toHaveBeenCalledTimes(1);
    expect(await (await call("u")).json()).toEqual({ stage: "new" });
  });
});
