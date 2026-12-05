// CORS for the browser demo page, which calls /mcp from the web app's origin. Only the configured
// origins get headers; a request without an Origin (a normal MCP client) needs none.

const ALLOW_HEADERS = "content-type, accept, mcp-session-id, mcp-protocol-version, last-event-id";

/** Headers to add to a real response. Empty unless the origin is allowed. */
export function corsHeaders(origin: string | null, allowed: string[]): Record<string, string> {
  if (origin === null || !allowed.includes(origin)) return {};
  return {
    "access-control-allow-origin": origin,
    "access-control-expose-headers": "mcp-session-id",
    vary: "Origin",
  };
}

/** Headers for the answer to a preflight (OPTIONS); null when the origin is not allowed. */
export function preflightHeaders(
  origin: string | null,
  allowed: string[],
): Record<string, string> | null {
  if (origin === null || !allowed.includes(origin)) return null;
  return {
    ...corsHeaders(origin, allowed),
    "access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
    "access-control-allow-headers": ALLOW_HEADERS,
    "access-control-max-age": "600",
  };
}
