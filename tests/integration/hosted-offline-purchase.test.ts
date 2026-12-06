import { expect, it, vi } from "vitest";
import { active, reserve } from "../../apps/buyer-mcp/src/hosted/session.ts";
import worker from "../../apps/buyer-mcp/src/hosted/worker.ts";
import { sha256Hex } from "../../packages/shared/src/hash.ts";
import { createFakeD1 } from "../unit/api/d1-fake.ts";

// Exercise the public MCP and real job table. Network and wallet boundaries use fixtures.
const { sign, purchase } = vi.hoisted(() => ({
  sign: vi.fn(async () => "0x12"),
  purchase: vi.fn(),
}));
vi.mock("../../apps/buyer-mcp/src/hosted/delegation.ts", () => ({ signDelegatedHash: sign }));
vi.mock("../../apps/web/src/purchase/account.ts", () => ({
  inspectBuyerAccount: async () => ({
    kind: "ready",
    associated: true,
    balanceAtomic: "10000",
    accountId: "0.0.123",
    publicKey: "fixture",
  }),
}));
vi.mock("../../apps/web/src/purchase/execute.ts", () => ({ executeWalletPurchase: purchase }));

it("delivers the paid article and transaction ID through MCP after the browser has gone", async () => {
  const db = createFakeD1(),
    token = "a".repeat(64),
    id = await sha256Hex(token),
    expires = Date.now() + 60000;
  await db
    .prepare(
      "INSERT INTO buyer_sessions(id,owner,address,budget,allow_association,expires,wallet_id,activated) VALUES(?,?,?,10000,0,?,?,1)",
    )
    .bind(id, "reader", "address", expires, "wallet-id")
    .run();
  const g = await active(db, id);
  if (!g) throw Error();
  const job = await reserve(db, g, "article", 1, 10000);
  purchase.mockImplementation(async (input) => {
    input.onPreflight({ asset: "0.0.429274", amount: "10000" });
    await input.signHash("0x12");
    return {
      markdown: "# Verified example",
      transactionId: "simulated-tx",
      citation: { verified: true },
    };
  });
  const env = {
    DB: db,
    API: { fetch },
    SELLER: { fetch },
    API_URL: "https://api.example",
    WEB_ORIGIN: "https://web.example",
  };
  async function call(name: string, args: object) {
    const response = await worker.fetch(
      new Request("https://buyer.example/mcp", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name, arguments: args },
        }),
      }),
      env,
    );
    const reply = (await response.json()) as {
      result: { content: [{ text: string }]; isError?: boolean };
    };
    return reply.result;
  }
  for (let poll = 0; poll < 2; poll++) {
    const result = await call("job_status", { id: job.id });
    expect(JSON.parse(result.content[0].text)).toMatchObject({
      state: "done",
      result: { markdown: "# Verified example", transactionId: "simulated-tx" },
    });
  }
  expect(sign).toHaveBeenCalledExactlyOnceWith(env, "wallet-id", "0x12", expires);
  expect(purchase).toHaveBeenCalledTimes(1);
  await call("stop_session", {});
  expect((await call("job_status", { id: job.id })).isError).toBe(true);
});
