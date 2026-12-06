import { beforeEach, expect, it, vi } from "vitest";
import {
  approveReader,
  beginReader,
  type ReaderEnv,
} from "../../../apps/buyer-mcp/src/hosted/reader.ts";
import { createFakeD1 } from "../api/d1-fake.ts";

const { wallets, verify, complete } = vi.hoisted(() => ({
  wallets: { get: vi.fn(), create: vi.fn() },
  verify: vi.fn(),
  complete: vi.fn(),
}));
vi.mock("../../../apps/buyer-mcp/src/hosted/delegation.ts", () => ({
  privyClient: () => ({
    utils: () => ({ auth: () => ({ verifyAccessToken: verify }) }),
    wallets: () => wallets,
  }),
}));

const web = "https://web.example";
const request = {
  responseType: "code",
  codeChallenge: "challenge",
  codeChallengeMethod: "S256",
  redirectUri: "http://localhost:41367/callback",
  scope: [],
};
let env: ReaderEnv;
async function start() {
  const response = await beginReader(new Request("https://reader.example/authorize"), env);
  return new URLSearchParams(new URL(response.headers.get("Location") ?? "").hash.slice(1)).get(
    "reader",
  );
}
function approve(challenge: string | null, token = "alice", origin = web) {
  return approveReader(
    new Request("https://reader.example/reader/approve", {
      method: "POST",
      headers: { Origin: origin, Authorization: `Bearer ${token}` },
      body: JSON.stringify({ challenge, amount: 10000, association: false }),
    }),
    env,
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  const stored = new Map();
  wallets.get.mockImplementation(async (id: string) => {
    const wallet = stored.get(id);
    if (!wallet) throw Object.assign(Error(), { status: 404 });
    return wallet;
  });
  wallets.create.mockImplementation(async (input) => {
    const wallet = {
      ...input,
      id: `wal-${stored.size}`,
      address: `0x${String(stored.size).padStart(40, "0")}`,
    };
    stored.set(`ext_wal_${input.external_id}`, wallet);
    return wallet;
  });
  verify.mockImplementation(async (token) => {
    if (token === "invalid") throw Error();
    return { user_id: `did:privy:${token}` };
  });
  complete.mockResolvedValue({ redirectTo: "http://localhost:41367/callback?code=code" });
  env = {
    DB: createFakeD1(),
    WEB_ORIGIN: web,
    PRIVY_SIGNER_ID: "quorum",
    OAUTH_PROVIDER: {
      parseAuthRequest: vi.fn().mockResolvedValue(request),
      completeAuthorization: complete,
    },
  } as unknown as ReaderEnv;
});

it("keeps a dedicated wallet per verified reader and replaces only that reader's budget", async () => {
  for (const who of ["alice", "bob", "alice"])
    expect((await approve(await start(), who)).status).toBe(200);
  expect(wallets.create).toHaveBeenCalledTimes(2);
  const rows = await env.DB.prepare(
    "SELECT wallet_id,budget,revoked,activated,allow_association FROM buyer_sessions ORDER BY rowid",
  ).all();
  expect(rows.results.map((r) => [r.wallet_id, r.revoked])).toEqual([
    ["wal-0", 1],
    ["wal-1", 0],
    ["wal-0", 0],
  ]);
  expect(rows.results[2]).toMatchObject({ budget: 10000, activated: 1, allow_association: 0 });
});

it("requires a recent, one-use request, a verified login and the consent origin", async () => {
  const challenge = await start();
  expect((await approve(challenge, "alice", "https://wrong.example")).status).toBe(403);
  expect((await approve(challenge, "invalid")).status).toBe(401);
  expect(wallets.create).not.toHaveBeenCalled();
  expect((await approve(challenge)).status).toBe(200);
  expect((await approve(challenge)).status).toBe(410);
  const expired = await start();
  await env.DB.prepare("UPDATE reader_authorizations SET expires=0").run();
  expect((await approve(expired)).status).toBe(410);
  expect(complete).toHaveBeenCalledTimes(1);
});

it.each([{ redirectUri: "https://remote.example/callback" }, { codeChallengeMethod: "plain" }])(
  "rejects unsuitable CLI callbacks or PKCE",
  async (change) => {
    vi.mocked(env.OAUTH_PROVIDER.parseAuthRequest).mockResolvedValue({
      ...request,
      ...change,
      clientId: "cli",
      state: "state",
    });
    expect((await beginReader(new Request("https://reader.example/authorize"), env)).status).toBe(
      400,
    );
  },
);

vi.mock("cloudflare:workers", () => ({ WorkerEntrypoint: class {} }));

it("exchanges a Claude-style PKCE code and calls the protected MCP using the resulting budget", async () => {
  const { default: entry } = await import("../../../apps/buyer-mcp/src/hosted/entry.ts");
  const base = "https://fetchdog-buyer-mcp.avp-104-106-107-a78.workers.dev";
  const resource = base + "/reader/mcp";
  const kv = new Map<string, string>();
  const runtime = {
    ...env,
    OAUTH_PROVIDER: undefined,
    API_URL: "https://api.example",
    OAUTH_KV: {
      put: async (key: string, value: string) => {
        kv.set(key, value);
      },
      get: async (key: string, options?: { type: string }) => {
        const value = kv.get(key);
        return value && options?.type === "json" ? JSON.parse(value) : (value ?? null);
      },
      list: async ({ prefix }: { prefix: string }) => ({
        keys: [...kv.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })),
        list_complete: true,
      }),
      delete: async (key: string) => {
        kv.delete(key);
      },
    },
  } as unknown as ReaderEnv;
  const send = (path: string, init?: RequestInit) =>
    entry.fetch(new Request(base + path, init), runtime, {} as ExecutionContext);
  expect((await send("/reader/mcp", { method: "POST" })).status).toBe(401);
  const jsonPost = (body: unknown) => ({
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const redirect = "http://localhost:43675/callback";
  const registered = await send(
    "/oauth/register",
    jsonPost({
      redirect_uris: [redirect],
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
    }),
  );
  expect(registered.status).toBe(201);
  const { client_id } = (await registered.json()) as { client_id: string };
  const verifier = "a".repeat(64);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  const challenge = btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
  const auth = await send(
    "/authorize?" +
      new URLSearchParams({
        client_id,
        resource,
        redirect_uri: redirect,
        response_type: "code",
        state: "local",
        code_challenge: challenge,
        code_challenge_method: "S256",
      }),
  );
  expect(auth.status).toBe(302);
  const handle = new URLSearchParams(new URL(auth.headers.get("Location") ?? "").hash.slice(1)).get(
    "reader",
  );
  const approval = await send("/reader/approve", {
    ...jsonPost({ challenge: handle, amount: 10000, association: false }),
    headers: { Origin: web, Authorization: "Bearer alice", "Content-Type": "application/json" },
  });
  expect(approval.status).toBe(200);
  const callback = new URL(((await approval.json()) as { redirectTo: string }).redirectTo);
  expect(callback.searchParams.get("state")).toBe("local");
  const token = await send("/oauth/token", {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "authorization_code",
      resource,
      redirect_uri: redirect,
      client_id,
      code: callback.searchParams.get("code") ?? "",
      code_verifier: verifier,
    }),
  });
  expect(token.status).toBe(200);
  const issued = (await token.json()) as { access_token: string; refresh_token?: string };
  expect(issued.refresh_token).toBeUndefined();
  const call = {
    ...jsonPost({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: "stop_session", arguments: {} },
    }),
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      Authorization: "Bearer " + issued.access_token,
    },
  };
  const stopped = await send("/reader/mcp", call);
  expect(await stopped.text()).toContain("stopped");
  expect((await send("/reader/mcp", call)).status).toBe(401);
});
