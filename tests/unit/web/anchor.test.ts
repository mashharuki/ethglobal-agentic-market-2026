import { type Hex, keccak256 } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  anchorVersion,
  buildSignedRecord,
  confirmRecord,
} from "../../../apps/web/src/author/anchor.ts";
import { inspectBuyerAccount } from "../../../apps/web/src/purchase/account.ts";
import { encodeVersionRecord } from "../../../packages/shared/src/index";

vi.mock("../../../apps/web/src/purchase/account.ts");
afterEach(() => vi.resetAllMocks());

const wallet = privateKeyToAccount(`0x${"11".repeat(32)}`);
const sha = "a".repeat(64);
const signHash = vi.fn(async (hash: Hex) => wallet.sign({ hash }));
const record = { articleId: "a1", version: 2, bodySha256: sha };

describe("the version record the author's wallet signs", () => {
  it("is a message to the topic, paid for and signed by the author's own account", async () => {
    const publicKey = (await import("viem")).hexToBytes(wallet.publicKey);
    const compressed = `${(publicKey[64] ?? 0) % 2 === 0 ? "02" : "03"}${Buffer.from(publicKey.slice(1, 33)).toString("hex")}`;
    const { transaction, close } = await buildSignedRecord({
      accountId: "0.0.7162784",
      topicId: "0.0.1002",
      record,
      publicKey: compressed,
      signHash,
      network: "hedera:testnet",
    });
    close();
    expect(transaction.topicId?.toString()).toBe("0.0.1002");
    expect(new TextDecoder().decode(transaction.message ?? new Uint8Array())).toBe(
      encodeVersionRecord(record),
    );
    expect(transaction.transactionId?.accountId?.toString()).toBe("0.0.7162784");
    // A transaction is signed once for each node it may be sent to.
    expect(signHash).toHaveBeenCalled();
    expect(signHash.mock.calls[0]?.[0]).toMatch(/^0x[0-9a-f]{64}$/);
  });
});

describe("anchoring from a wallet", () => {
  const run = () =>
    anchorVersion({
      mirrorUrl: "https://mirror.example",
      address: wallet.address,
      accountId: "0.0.7162784",
      topicId: "0.0.1002",
      record,
      signHash,
    });

  it("refuses to sign for a wallet that is not the registered payee account", async () => {
    vi.mocked(inspectBuyerAccount).mockResolvedValue({ kind: "no_account" });
    await expect(run()).rejects.toThrow("wallet_mismatch");
    vi.mocked(inspectBuyerAccount).mockResolvedValue({ kind: "no_key", accountId: "0.0.9" });
    await expect(run()).rejects.toThrow("wallet_mismatch");
    expect(signHash).not.toHaveBeenCalled();
  });

  it("does not sign while the Mirror Node is down", async () => {
    vi.mocked(inspectBuyerAccount).mockResolvedValue({ kind: "mirror_unavailable" });
    await expect(run()).rejects.toThrow("mirror_unavailable");
    expect(signHash).not.toHaveBeenCalled();
  });
});

describe("confirming a recorded version with the API", () => {
  const input = { articleId: "a1", version: 2, topicId: "0.0.1002", sequence: 5 };
  const reply = (status: number, body: unknown = {}) =>
    new Response(JSON.stringify(body), { status });
  const fast = { attempts: 4, delayMs: 0, sleep: async () => {} };

  it("retries while the Mirror Node has not caught up, then reports sellable", async () => {
    const call = vi
      .fn()
      .mockResolvedValueOnce(reply(409, { reason: "message_not_found" }))
      .mockResolvedValueOnce(reply(503))
      .mockResolvedValueOnce(reply(200));
    expect(await confirmRecord(call, input, fast)).toEqual({ kind: "sellable" });
    expect(call).toHaveBeenCalledTimes(3);
    expect(call).toHaveBeenCalledWith("/api/articles/a1/versions/2/hcs", {
      method: "POST",
      body: JSON.stringify({ topicId: "0.0.1002", sequence: 5 }),
    });
  });

  it("stops at once on an answer that will not change, and says why", async () => {
    const call = vi.fn(async () => reply(409, { reason: "not_author" }));
    expect(await confirmRecord(call, input, fast)).toEqual({
      kind: "rejected",
      reason: "not_author",
    });
    expect(call).toHaveBeenCalledTimes(1);
  });

  it("gives up after the attempts and says it is still pending", async () => {
    const call = vi.fn(async () => reply(409, { reason: "message_not_found" }));
    expect(await confirmRecord(call, input, fast)).toEqual({ kind: "pending" });
    expect(call).toHaveBeenCalledTimes(4);
  });
});
