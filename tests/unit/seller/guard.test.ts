import { describe, expect, it } from "vitest";
import { createGuard } from "../../../apps/seller-mcp/src/guard";

const ALLOWED = "https://fetchdog.example";
let now = 1_000_000;
const guard = (over: Partial<Parameters<typeof createGuard>[0]> = {}) =>
  createGuard({
    allowedOrigins: [ALLOWED],
    maxBytes: 100,
    limit: 3,
    windowMs: 60_000,
    now: () => now,
    ...over,
  });

const post = (body: string, headers: Record<string, string> = {}) =>
  new Request("https://seller.example/mcp", {
    method: "POST",
    body,
    headers: { "cf-connecting-ip": "1.1.1.1", ...headers },
  });

describe("seller MCP guard", () => {
  it("lets a request without an Origin through (a non-browser MCP client)", async () => {
    const result = await guard().check(post("{}"));
    expect(result.ok).toBe(true);
  });

  it("lets a configured origin through and refuses any other with 403", async () => {
    expect((await guard().check(post("{}", { Origin: ALLOWED }))).ok).toBe(true);
    const refused = await guard().check(post("{}", { Origin: "https://evil.example" }));
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.response.status).toBe(403);
  });

  it("refuses a body over the limit with 413, even without a Content-Length header", async () => {
    const result = await guard().check(post("x".repeat(101)));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(413);
  });

  it("passes the body on intact when it is within the limit", async () => {
    const result = await guard().check(post('{"jsonrpc":"2.0"}'));
    expect(result.ok && (await result.request.text())).toBe('{"jsonrpc":"2.0"}');
  });

  it("limits how often one caller may ask (429), per window, per caller", async () => {
    const g = guard();
    for (let i = 0; i < 3; i += 1) expect((await g.check(post("{}"))).ok).toBe(true);
    const fourth = await g.check(post("{}"));
    expect(fourth.ok).toBe(false);
    if (!fourth.ok) {
      expect(fourth.response.status).toBe(429);
      expect(fourth.response.headers.get("retry-after")).not.toBeNull();
    }
    expect((await g.check(post("{}", { "cf-connecting-ip": "2.2.2.2" }))).ok).toBe(true);
    now += 61_000;
    expect((await g.check(post("{}"))).ok).toBe(true);
  });

  it("does not forget a caller by an unbounded number of distinct callers", async () => {
    const g = guard({ limit: 1 });
    for (let i = 0; i < 2000; i += 1) {
      await g.check(post("{}", { "cf-connecting-ip": `10.0.${i >> 8}.${i & 255}` }));
    }
    expect(g.trackedCallers()).toBeLessThanOrEqual(1000);
  });
});
