import { expect, it, vi } from "vitest";
import { active, browserRoute, reserve } from "../../apps/buyer-mcp/src/hosted/session.ts";
import worker from "../../apps/buyer-mcp/src/hosted/worker.ts";
import { budgetConsent } from "../../packages/shared/src/buyer-session.ts";
import { sha256Hex } from "../../packages/shared/src/hash.ts";
import { createFakeD1 } from "../unit/api/d1-fake.ts";

async function setup(association: boolean) {
  const db = createFakeD1();
  const secret = "a".repeat(64),
    token = await sha256Hex(secret),
    id = await sha256Hex(token);
  await db
    .prepare(
      "INSERT INTO buyer_sessions(id,owner,address,budget,allow_association,expires) VALUES(?,?,?,10000,?,?)",
    )
    .bind(id, "owner", "wallet", Number(association), Date.now() + 100000)
    .run();
  const grant = await active(db, id);
  if (!grant) throw Error();
  const boundService = { fetch: (...args: Parameters<typeof fetch>) => fetch(...args) };
  const env = {
    API: boundService,
    SELLER: boundService,
    DB: db,
    WEB_ORIGIN: "https://web.example",
    API_URL: "https://api.example",
  };
  const call = (path: string, key = secret, body = {}) =>
    browserRoute(
      env,
      new Request(`https://test.example${path}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${key}` },
        body: JSON.stringify(body),
      }),
      path,
    );
  return { db, grant, call, token, env };
}
it("enforces one total budget across concurrent articles and returns the existing job on retry", async () => {
  const { db, grant, call, token } = await setup(false);
  const [a, b] = await Promise.all([
    reserve(db, grant, "first", 1, 10000),
    reserve(db, grant, "second", 1, 10000),
  ]);
  expect(a).toMatchObject({ state: "queued" });
  expect(b).toMatchObject({ stopped: true });
  expect(await reserve(db, grant, "first", 1, 10000)).toEqual(a);
  expect((await call("/claim", token)).status).toBe(401);
  const claimed = await (await call("/claim")).json();
  expect(claimed).toMatchObject({ job: { article: "first" } });
  expect(await (await call("/claim")).json()).toEqual({ job: null });
  expect(await reserve(db, grant, "USDC", 0, 0)).toMatchObject({ stopped: true });
});
it("allows one association independent of purchase budget and revokes pending authority", async () => {
  const { db, grant, call } = await setup(true);
  expect(await reserve(db, grant, "article", 1, 10000)).toMatchObject({ state: "queued" });
  const job = await reserve(db, grant, "USDC", 0, 0);
  expect(job).toMatchObject({ state: "queued" });
  expect(await reserve(db, grant, "USDC", 0, 0)).toEqual(job);
  await call("/stop");
  expect((await call("/claim")).status).toBe(401);
});
it("serves a discoverable remote MCP with wallet and purchase tools", async () => {
  const { env } = await setup(true);
  const res = await worker.fetch(
    new Request("https://test.example/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
    }),
    env,
  );
  expect(res.status).toBe(200);
  expect(await res.text()).toContain("assess_and_buy");
});

it("requires the connected wallet's budget signature and rejects replay after revocation", async () => {
  const { env } = await setup(false);
  const { generatePrivateKey, privateKeyToAccount } = await import("viem/accounts");
  const wallet = privateKeyToAccount(generatePrivateKey());
  const secret = "b".repeat(64),
    id = await sha256Hex(await sha256Hex(secret)),
    expires = Date.now() + 50000;
  const signature = await wallet.signMessage({
    message: budgetConsent(id, wallet.address, 10000, true, expires),
  });
  const approve = (amount: number) =>
    browserRoute(
      env,
      new Request("https://test.example/approve", {
        method: "POST",
        headers: { Authorization: `Bearer ${secret}`, "X-Privy-Token": "test-login" },
        body: JSON.stringify({
          address: wallet.address,
          amount,
          association: true,
          expires,
          signature,
        }),
      }),
      "/approve",
    );
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url, options) => {
      expect(options.redirect).toBe("manual");
      expect(options.headers.Authorization).toBe("Bearer test-login");
      return Response.json({ authorId: "another-owner" });
    }),
  );
  try {
    expect((await approve(20000)).status).toBe(403);
    expect((await approve(10000)).status).toBe(200);
    await browserRoute(
      env,
      new Request("https://test.example/stop", { headers: { Authorization: `Bearer ${secret}` } }),
      "/stop",
    );
    expect((await approve(10000)).status).toBe(409);
    expect(await active(env.DB, id)).toBeNull();
  } finally {
    vi.unstubAllGlobals();
  }
});
