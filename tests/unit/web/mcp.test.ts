import { describe, expect, it } from "vitest";
import { askScope } from "../../../apps/web/src/resolve/mcp";

// The browser talks to the seller MCP over Streamable HTTP: initialize, then tools/call. Replies come
// as server-sent events or as plain JSON; a session id travels in a header.

const sse = (payload: unknown) => `event: message\ndata: ${JSON.stringify(payload)}\n\n`;

interface Call {
  method: string;
  headers: Record<string, string>;
  body: { method?: string; params?: { name?: string; arguments?: unknown } };
}

function fakeServer(answer: unknown, options: { json?: boolean; noSession?: boolean } = {}) {
  const calls: Call[] = [];
  const fetchImpl: typeof fetch = async (_url, init) => {
    const body = JSON.parse(String(init?.body));
    const headers = Object.fromEntries(new Headers(init?.headers).entries());
    calls.push({ method: init?.method ?? "GET", headers, body });
    if (body.method === "initialize") {
      return new Response(
        sse({ jsonrpc: "2.0", id: body.id, result: { protocolVersion: "2025-03-26" } }),
        {
          headers: {
            "content-type": "text/event-stream",
            ...(options.noSession ? {} : { "mcp-session-id": "sess-1" }),
          },
        },
      );
    }
    if (body.method === "notifications/initialized") return new Response(null, { status: 202 });
    const result = { content: [{ type: "text", text: JSON.stringify(answer) }] };
    const reply = { jsonrpc: "2.0", id: body.id, result };
    return options.json
      ? Response.json(reply)
      : new Response(sse(reply), { headers: { "content-type": "text/event-stream" } });
  };
  return { fetchImpl, calls };
}

const answer = { answer: "対象です", status: "verified", sourceFields: ["operation"] };
const input = { articleId: "a1", version: 1, question: "cancelTimeLockExecution は？" };

describe("askScope over MCP", () => {
  it("initializes, then calls ask_scope with the session id, and returns the answer", async () => {
    const { fetchImpl, calls } = fakeServer(answer);
    expect(await askScope("https://seller.example/mcp", input, fetchImpl)).toEqual(answer);
    expect(calls.map((c) => c.body.method)).toEqual([
      "initialize",
      "notifications/initialized",
      "tools/call",
    ]);
    expect(calls[2]?.body.params).toEqual({ name: "ask_scope", arguments: input });
    expect(calls[2]?.headers["mcp-session-id"]).toBe("sess-1");
    expect(calls.every((c) => c.headers["content-type"] === "application/json")).toBe(true);
  });

  it("accepts a plain JSON reply and a server that sends no session id", async () => {
    const { fetchImpl } = fakeServer(answer, { json: true, noSession: true });
    expect(await askScope("https://seller.example/mcp", input, fetchImpl)).toEqual(answer);
  });

  it("fails clearly when the server answers with an error or something unexpected", async () => {
    const failing: typeof fetch = async () => new Response("nope", { status: 500 });
    await expect(askScope("https://seller.example/mcp", input, failing)).rejects.toThrow(/500/);
    const garbage: typeof fetch = async () => new Response("event: message\ndata: not-json\n\n");
    await expect(askScope("https://seller.example/mcp", input, garbage)).rejects.toThrow();
  });

  it("rejects an answer that is not in the agreed shape", async () => {
    const { fetchImpl } = fakeServer({ answer: "x", status: "maybe", sourceFields: [] });
    await expect(askScope("https://seller.example/mcp", input, fetchImpl)).rejects.toThrow();
  });
});
