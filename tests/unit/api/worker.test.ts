import { afterEach, describe, expect, it, vi } from "vitest";
import { ConfigError, loadConfig } from "../../../apps/api/src/config";
import { describeError } from "../../../apps/api/src/errors";
import worker, { createApp } from "../../../apps/api/src/worker";

const app = worker;

const ORIGIN = "https://fetchdog.example";
const env = (vars: Record<string, string> = { ALLOWED_ORIGINS: ORIGIN }) =>
  vars as unknown as CloudflareBindings;

afterEach(() => vi.restoreAllMocks());

describe("config", () => {
  it("parses a comma-separated list of origins", () => {
    expect(loadConfig({ ALLOWED_ORIGINS: `${ORIGIN}, https://b.example` }).allowedOrigins).toEqual([
      ORIGIN,
      "https://b.example",
    ]);
    expect(loadConfig({}).allowedOrigins).toEqual([]);
  });

  it("reports only the variable name when a value is invalid", () => {
    expect(() => loadConfig({ ALLOWED_ORIGINS: "https://a.example/path" })).toThrow(ConfigError);
    try {
      loadConfig({ ALLOWED_ORIGINS: "not a url with SECRET-VALUE" });
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigError);
      expect((error as ConfigError).invalid).toEqual(["ALLOWED_ORIGINS"]);
      expect(JSON.stringify(error)).not.toContain("SECRET-VALUE");
    }
  });
});

describe("worker", () => {
  it("answers /health", async () => {
    const response = await app.request("/health", {}, env());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
  });

  it("returns a JSON 404", async () => {
    const response = await app.request("/nope", {}, env());
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "not_found" });
  });

  it("allows the configured origin and exposes the x402 v2 response headers", async () => {
    const response = await app.request("/health", { headers: { Origin: ORIGIN } }, env());
    expect(response.headers.get("access-control-allow-origin")).toBe(ORIGIN);
    expect(response.headers.get("access-control-expose-headers")).toContain("PAYMENT-REQUIRED");
    expect(response.headers.get("access-control-expose-headers")).toContain("PAYMENT-RESPONSE");
  });

  it("answers a preflight with the x402 request header allowed", async () => {
    const response = await app.request(
      "/api/articles/a/versions/1/content",
      {
        method: "OPTIONS",
        headers: { Origin: ORIGIN, "Access-Control-Request-Method": "GET" },
      },
      env(),
    );
    expect(response.headers.get("access-control-allow-headers")).toContain("PAYMENT-SIGNATURE");
  });

  it("does not allow an origin that is not configured", async () => {
    const response = await app.request(
      "/health",
      { headers: { Origin: "https://evil.example" } },
      env(),
    );
    expect(response.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("refuses to run with a broken configuration and names only the variable", async () => {
    const response = await app.request(
      "/health",
      {},
      env({ ALLOWED_ORIGINS: "https://a.example/x" }),
    );
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "misconfigured", invalid: ["ALLOWED_ORIGINS"] });
  });
});

describe("error handling never leaks secrets, signatures or bodies (FR-025)", () => {
  it("logs only the error class, request id, method and path", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const failing = createApp();
    failing.get("/__test_throw", () => {
      throw new Error("secret message JWT-SECRET SIGNED-PAYMENT PAID-BODY");
    });
    const response = await failing.request(
      "/__test_throw?token=QUERY-SECRET",
      { headers: { "PAYMENT-SIGNATURE": "SIGNED-PAYMENT", Authorization: "Bearer JWT-SECRET" } },
      env(),
    );
    expect(response.status).toBe(500);
    const body = JSON.stringify(await response.json());
    expect(body).toContain("internal_error");
    for (const secret of ["JWT-SECRET", "SIGNED-PAYMENT", "PAID-BODY", "QUERY-SECRET"]) {
      expect(body).not.toContain(secret);
      expect(JSON.stringify(log.mock.calls)).not.toContain(secret);
    }
    expect(log).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(log.mock.calls[0]?.[0]))).toMatchObject({
      level: "error",
      name: "Error",
      method: "GET",
      path: "/__test_throw",
    });
  });

  it("describes non-Error throwables without reading them", () => {
    const log = describeError({ secret: "x" }, new Request("https://a.example/p?q=1"), "id");
    expect(log).toEqual({
      level: "error",
      name: "UnknownError",
      requestId: "id",
      method: "GET",
      path: "/p",
    });
  });
});
