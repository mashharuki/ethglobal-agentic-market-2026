// A small MCP client for the browser: the seller agent's `ask_scope` over Streamable HTTP. It does
// the three calls the protocol needs (initialize, initialized, tools/call) and reads the reply,
// which comes as a server-sent event or as plain JSON.

export interface ScopeAnswer {
  answer: string;
  status: "verified" | "excluded" | "unverified";
  sourceFields: string[];
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

function toScopeAnswer(value: unknown): ScopeAnswer {
  if (
    !isRecord(value) ||
    typeof value.answer !== "string" ||
    !["verified", "excluded", "unverified"].includes(String(value.status)) ||
    !Array.isArray(value.sourceFields) ||
    !value.sourceFields.every((f) => typeof f === "string")
  ) {
    throw new Error("the seller agent's answer is not in the expected shape");
  }
  return value as unknown as ScopeAnswer;
}

/** The text of a tools/call result, or an error if the call failed or has the wrong shape. */
function toolText(message: unknown): string {
  const result = isRecord(message) ? message.result : undefined;
  const first = isRecord(result) && Array.isArray(result.content) ? result.content[0] : undefined;
  if (
    !isRecord(result) ||
    result.isError === true ||
    !isRecord(first) ||
    typeof first.text !== "string"
  ) {
    throw new Error("the seller agent could not answer");
  }
  return first.text;
}

/** The JSON-RPC message in a reply: the `data:` line of an event stream, or the plain JSON body. */
function readMessage(contentType: string, text: string): unknown {
  if (!contentType.includes("text/event-stream")) return JSON.parse(text);
  const data = text
    .split("\n")
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).trim())
    .at(-1);
  if (data === undefined) throw new Error("the seller agent sent no message");
  return JSON.parse(data);
}

export async function askScope(
  endpoint: string,
  input: { articleId: string; version: number; question: string },
  fetchImpl: typeof fetch = (url, init) => fetch(url, init),
): Promise<ScopeAnswer> {
  const post = async (body: unknown, session: string | null) => {
    const response = await fetchImpl(endpoint, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        ...(session === null ? {} : { "mcp-session-id": session }),
      },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`the seller agent answered ${response.status}`);
    return response;
  };

  const init = await post(
    {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-03-26",
        capabilities: {},
        clientInfo: { name: "fetchdog-web", version: "0" },
      },
    },
    null,
  );
  const session = init.headers.get("mcp-session-id");
  await init.text();
  await post({ jsonrpc: "2.0", method: "notifications/initialized" }, session);

  const call = await post(
    {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: { name: "ask_scope", arguments: input },
    },
    session,
  );
  const message = readMessage(call.headers.get("content-type") ?? "", await call.text());
  return toScopeAnswer(JSON.parse(toolText(message)));
}
