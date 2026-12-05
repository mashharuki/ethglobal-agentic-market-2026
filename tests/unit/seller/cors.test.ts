import { describe, expect, it } from "vitest";
import { corsHeaders, preflightHeaders } from "../../../apps/seller-mcp/src/cors";

const ALLOWED = ["https://fetchdog.example"];

describe("seller MCP CORS (the browser demo page calls /mcp)", () => {
  it("adds nothing for a request without an Origin (a non-browser client)", () => {
    expect(corsHeaders(null, ALLOWED)).toEqual({});
  });

  it("echoes a configured origin and exposes the MCP session header", () => {
    const headers = corsHeaders("https://fetchdog.example", ALLOWED);
    expect(headers["access-control-allow-origin"]).toBe("https://fetchdog.example");
    expect(headers["access-control-expose-headers"]).toContain("mcp-session-id");
    expect(headers.vary).toBe("Origin");
  });

  it("gives another origin no CORS headers at all", () => {
    expect(corsHeaders("https://evil.example", ALLOWED)).toEqual({});
    expect(corsHeaders("https://fetchdog.example", [])).toEqual({});
  });

  it("answers a preflight for the headers an MCP client sends", () => {
    const headers = preflightHeaders("https://fetchdog.example", ALLOWED);
    expect(headers?.["access-control-allow-origin"]).toBe("https://fetchdog.example");
    expect(headers?.["access-control-allow-methods"]).toContain("POST");
    for (const h of ["content-type", "accept", "mcp-session-id", "mcp-protocol-version"]) {
      expect(headers?.["access-control-allow-headers"]).toContain(h);
    }
    expect(preflightHeaders("https://evil.example", ALLOWED)).toBeNull();
    expect(preflightHeaders(null, ALLOWED)).toBeNull();
  });
});
