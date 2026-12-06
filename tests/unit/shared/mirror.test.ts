import { describe, expect, it } from "vitest";
import {
  accountIdForEvmAddress,
  compareConsensusTimestamps,
  createMirrorClient,
  getAccountEcdsaKey,
  getHcsMessage,
  getTokenTransfers,
  hederaIdFromLongZeroAddress,
  isTokenAssociated,
  listHcsMessages,
  MirrorError,
  normalizeAccountId,
  toMirrorTransactionId,
} from "../../../packages/shared/src/index";
import { fakeFetch, jsonResponse } from "./fixtures";

const BASE = "https://mirror.example";

describe("account id normalization", () => {
  it("keeps shard.realm.num and drops a checksum suffix", () => {
    expect(normalizeAccountId("0.0.11723619")).toBe("0.0.11723619");
    expect(normalizeAccountId(" 0.0.11723619-abcde ")).toBe("0.0.11723619");
  });

  it("rejects anything that is not an account id", () => {
    expect(() => normalizeAccountId("0x326e3f24542507f2b8dc251dc7da529c0c2b5972")).toThrow(
      MirrorError,
    );
    expect(() => normalizeAccountId("0.0")).toThrow(MirrorError);
  });
});

describe("transaction ids", () => {
  it("converts the SDK form to the Mirror Node form", () => {
    expect(toMirrorTransactionId("0.0.1234@1700000000.123456789")).toBe(
      "0.0.1234-1700000000-123456789",
    );
    expect(toMirrorTransactionId("0.0.1234@1700000000.5")).toBe("0.0.1234-1700000000-000000005");
  });

  it("passes the Mirror form through and rejects garbage", () => {
    expect(toMirrorTransactionId("0.0.1234-1700000000-123456789")).toBe(
      "0.0.1234-1700000000-123456789",
    );
    expect(() => toMirrorTransactionId("not-a-transaction")).toThrow(MirrorError);
  });
});

describe("consensus timestamps", () => {
  it("compares by nanoseconds, not as strings", () => {
    expect(compareConsensusTimestamps("1700000000.000000001", "1700000000.000000002")).toBe(-1);
    expect(compareConsensusTimestamps("1700000000.5", "1700000000.500000000")).toBe(0);
    // "9.x" > "10.x" as strings, but earlier as numbers
    expect(compareConsensusTimestamps("9.000000000", "10.000000000")).toBe(-1);
  });

  it("orders by consensus time even when the transaction id says otherwise", () => {
    // the id carries the sender's valid-start time, which can be earlier than a record that
    // reached consensus first; only the consensus timestamp decides the order
    const idStartedAt = "1700000000.000000000";
    const hcsConsensus = "1700000005.000000000";
    const payConsensus = "1700000010.000000000";
    expect(compareConsensusTimestamps(idStartedAt, hcsConsensus)).toBe(-1);
    expect(compareConsensusTimestamps(payConsensus, hcsConsensus)).toBe(1);
  });

  it("rejects malformed timestamps", () => {
    expect(() => compareConsensusTimestamps("abc", "1.0")).toThrow(MirrorError);
  });
});

describe("mirror node reads", () => {
  it("resolves an EVM address to an account id and returns null when unknown", async () => {
    const client = createMirrorClient(
      BASE,
      fakeFetch({
        "/api/v1/accounts/0x326e3f24542507f2b8dc251dc7da529c0c2b5972": () =>
          jsonResponse({ account: "0.0.11723619" }),
        "/api/v1/accounts/0x0000000000000000000000000000000000000001": () => jsonResponse({}, 404),
      }),
    );
    expect(await accountIdForEvmAddress(client, "0x326e3f24542507f2b8dc251dc7da529c0c2b5972")).toBe(
      "0.0.11723619",
    );
    expect(
      await accountIdForEvmAddress(client, "0x0000000000000000000000000000000000000001"),
    ).toBeNull();
  });

  it("reads the token association from /accounts/{id}/tokens, not from balance.tokens", async () => {
    const client = createMirrorClient(
      BASE,
      fakeFetch({
        "/api/v1/accounts/0.0.7/tokens?token.id=0.0.429274": () =>
          jsonResponse({ tokens: [{ token_id: "0.0.429274", balance: 0 }] }),
        "/api/v1/accounts/0.0.8/tokens?token.id=0.0.429274": () => jsonResponse({ tokens: [] }),
      }),
    );
    expect(await isTokenAssociated(client, "0.0.7", "0.0.429274")).toBe(true);
    expect(await isTokenAssociated(client, "0.0.8", "0.0.429274")).toBe(false);
  });

  it("summarizes token transfers of the parent transaction only", async () => {
    const client = createMirrorClient(
      BASE,
      fakeFetch({
        "/api/v1/transactions/0.0.5-1700000000-000000001": () =>
          jsonResponse({
            transactions: [
              {
                result: "SUCCESS",
                consensus_timestamp: "1700000003.000000000",
                nonce: 0,
                token_transfers: [
                  { token_id: "0.0.429274", account: "0.0.6", amount: -10000 },
                  { token_id: "0.0.429274", account: "0.0.7", amount: 10000 },
                  { token_id: "0.0.999", account: "0.0.6", amount: -1 },
                ],
              },
              { result: "SUCCESS", consensus_timestamp: "1700000003.000000001", nonce: 1 },
            ],
          }),
      }),
    );
    const summary = await getTokenTransfers(client, "0.0.5@1700000000.1", "0.0.429274");
    expect(summary).toEqual({
      success: true,
      consensusTimestamp: "1700000003.000000000",
      transfers: [
        { account: "0.0.6", amount: -10000n },
        { account: "0.0.7", amount: 10000n },
      ],
    });
  });

  it("reports a failed transaction and a missing one", async () => {
    const client = createMirrorClient(
      BASE,
      fakeFetch({
        "/api/v1/transactions/0.0.5-1-000000001": () =>
          jsonResponse({
            transactions: [{ result: "INSUFFICIENT_TOKEN_BALANCE", consensus_timestamp: "1.0" }],
          }),
        "/api/v1/transactions/0.0.5-2-000000001": () => jsonResponse({}, 404),
      }),
    );
    expect((await getTokenTransfers(client, "0.0.5-1-000000001", "0.0.429274"))?.success).toBe(
      false,
    );
    expect(await getTokenTransfers(client, "0.0.5-2-000000001", "0.0.429274")).toBeNull();
  });

  it("decodes an HCS message payload as UTF-8", async () => {
    const payload = btoa(String.fromCharCode(...new TextEncoder().encode('{"v":1,"記事":"x"}')));
    const client = createMirrorClient(
      BASE,
      fakeFetch({
        "/api/v1/topics/0.0.55/messages/3": () =>
          jsonResponse({
            message: payload,
            consensus_timestamp: "1700000005.000000000",
            sequence_number: 3,
            topic_id: "0.0.55",
          }),
      }),
    );
    const message = await getHcsMessage(client, "0.0.55", 3);
    expect(message?.message).toBe('{"v":1,"記事":"x"}');
    expect(message?.consensusTimestamp).toBe("1700000005.000000000");
  });

  it("reports which account paid for an HCS message, and null when the node omits it", async () => {
    const payload = btoa("x");
    const client = createMirrorClient(
      BASE,
      fakeFetch({
        "/api/v1/topics/0.0.55/messages/4": () =>
          jsonResponse({
            message: payload,
            consensus_timestamp: "1700000006.000000000",
            sequence_number: 4,
            topic_id: "0.0.55",
            payer_account_id: "0.0.7162784",
          }),
        "/api/v1/topics/0.0.55/messages/5": () =>
          jsonResponse({
            message: payload,
            consensus_timestamp: "1700000007.000000000",
            sequence_number: 5,
            topic_id: "0.0.55",
          }),
      }),
    );
    expect((await getHcsMessage(client, "0.0.55", 4))?.payerAccountId).toBe("0.0.7162784");
    expect((await getHcsMessage(client, "0.0.55", 5))?.payerAccountId).toBeNull();
  });

  it("rejects responses that do not match the expected shape, and server errors", async () => {
    const client = createMirrorClient(
      BASE,
      fakeFetch({
        "/api/v1/accounts/0.0.7/tokens": () => jsonResponse({ unexpected: true }),
        "/api/v1/accounts/0.0.9/tokens": () => jsonResponse({}, 503),
      }),
    );
    await expect(isTokenAssociated(client, "0.0.7", "0.0.429274")).rejects.toThrow(MirrorError);
    await expect(isTokenAssociated(client, "0.0.9", "0.0.429274")).rejects.toMatchObject({
      status: 503,
    });
  });
});

describe("account key (ECDSA only, R-15)", () => {
  const KEY = `02${"ab".repeat(32)}`;
  const clientFor = (account: unknown, status = 200) =>
    createMirrorClient(
      BASE,
      fakeFetch({ "/api/v1/accounts/0.0.77": () => jsonResponse(account, status) }),
    );

  it("returns the compressed ECDSA secp256k1 public key of the account", async () => {
    const client = clientFor({ account: "0.0.77", key: { _type: "ECDSA_SECP256K1", key: KEY } });
    expect(await getAccountEcdsaKey(client, "0.0.77")).toEqual({ kind: "ecdsa", publicKey: KEY });
  });

  it("reports an Ed25519 or multi-key account as unsupported instead of guessing", async () => {
    const ed = clientFor({ account: "0.0.77", key: { _type: "ED25519", key: "cd".repeat(32) } });
    expect(await getAccountEcdsaKey(ed, "0.0.77")).toEqual({ kind: "unsupported" });
    const list = clientFor({ account: "0.0.77", key: { _type: "ProtobufEncoded", key: "0a00" } });
    expect(await getAccountEcdsaKey(list, "0.0.77")).toEqual({ kind: "unsupported" });
  });

  it("returns null for an unknown account", async () => {
    expect(await getAccountEcdsaKey(clientFor({}, 404), "0.0.77")).toBeNull();
  });
});

describe("createMirrorClient and `this` (Workers: Illegal invocation)", () => {
  it("calls the given fetch as a plain function, not as a method of the client", async () => {
    // Workers' `fetch` throws "Illegal invocation" when it is called with `this` set to another object.
    const strictFetch = function (this: unknown): Promise<Response> {
      if (this !== undefined) throw new TypeError("Illegal invocation");
      return Promise.resolve(jsonResponse({ tokens: [{ token_id: "0.0.429274" }] }));
    } as unknown as typeof fetch;
    const client = createMirrorClient(BASE, strictFetch);
    expect(await isTokenAssociated(client, "0.0.7", "0.0.429274")).toBe(true);
  });
});

describe("listing topic messages", () => {
  const b64 = (text: string) => btoa(text);
  const page = (sequences: number[], next: string | null) => ({
    messages: sequences.map((n) => ({
      message: b64(`m${n}`),
      consensus_timestamp: `1700000000.${String(n).padStart(9, "0")}`,
      sequence_number: n,
      topic_id: "0.0.55",
    })),
    links: { next },
  });

  it("returns a page newest first with the link to the next page", async () => {
    const client = createMirrorClient(
      BASE,
      fakeFetch({
        "/api/v1/topics/0.0.55/messages?order=desc&limit=2": () =>
          jsonResponse(
            page([5, 4], "/api/v1/topics/0.0.55/messages?order=desc&limit=2&sequencenumber=lt:4"),
          ),
        "/api/v1/topics/0.0.55/messages?order=desc&limit=2&sequencenumber=lt:4": () =>
          jsonResponse(page([3], null)),
      }),
    );
    const first = await listHcsMessages(client, "0.0.55", { limit: 2 });
    expect(first.messages.map((m) => m.message)).toEqual(["m5", "m4"]);
    expect(first.next).toBe(
      "/api/v1/topics/0.0.55/messages?order=desc&limit=2&sequencenumber=lt:4",
    );
    const second = await listHcsMessages(client, "0.0.55", { nextPath: first.next ?? "" });
    expect(second).toMatchObject({ next: null });
    expect(second.messages.map((m) => m.sequence)).toEqual([3]);
  });

  it("refuses a next link that points somewhere else", async () => {
    const client = createMirrorClient(BASE, fakeFetch({}));
    await expect(
      listHcsMessages(client, "0.0.55", { nextPath: "/api/v1/accounts/0.0.7" }),
    ).rejects.toThrow(MirrorError);
  });
});

describe("long-zero addresses", () => {
  it("turns the USDC token's EVM address into its Hedera id", () => {
    expect(hederaIdFromLongZeroAddress("0x0000000000000000000000000000000000068cda")).toBe(
      "0.0.429274",
    );
    expect(hederaIdFromLongZeroAddress("0x0000000000000000000000000000000000B2C3E3")).toBe(
      "0.0.11715555",
    );
  });
  it("returns null for an alias address or anything that is not an address", () => {
    expect(hederaIdFromLongZeroAddress("0x326e3f24542507f2b8dc251dc7da529c0c2b5972")).toBeNull();
    expect(hederaIdFromLongZeroAddress("0.0.5")).toBeNull();
  });
});
