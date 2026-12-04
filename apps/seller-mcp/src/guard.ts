// Checks every request to /mcp before the MCP server sees it: who is calling from a browser
// (Origin), how big the request is, and how often one caller asks. Public information only is
// served here, but an open endpoint still gets these three limits.

export interface GuardOptions {
  allowedOrigins: string[];
  maxBytes: number;
  /** Requests allowed per caller per window. */
  limit: number;
  windowMs: number;
  now(): number;
}

export type GuardResult = { ok: true; request: Request } | { ok: false; response: Response };

const MAX_TRACKED_CALLERS = 1000;

const refuse = (status: number, error: string, headers: Record<string, string> = {}) => ({
  ok: false as const,
  response: Response.json({ error }, { status, headers }),
});

/** Reads at most `maxBytes` of the body; null if there is more. */
async function readLimited(request: Request, maxBytes: number): Promise<string | null> {
  if (request.body === null) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

export function createGuard(options: GuardOptions) {
  const windows = new Map<string, { start: number; count: number }>();

  function allow(caller: string): number | null {
    const now = options.now();
    const current = windows.get(caller);
    if (current === undefined || now - current.start >= options.windowMs) {
      if (windows.size >= MAX_TRACKED_CALLERS) {
        for (const [key, value] of windows) {
          if (now - value.start >= options.windowMs) windows.delete(key);
        }
        // Still full of live windows: drop the oldest, never grow without bound.
        if (windows.size >= MAX_TRACKED_CALLERS) {
          const oldest = windows.keys().next().value;
          if (oldest !== undefined) windows.delete(oldest);
        }
      }
      windows.set(caller, { start: now, count: 1 });
      return null;
    }
    current.count += 1;
    return current.count > options.limit
      ? Math.ceil((current.start + options.windowMs - now) / 1000)
      : null;
  }

  return {
    trackedCallers: () => windows.size,
    async check(request: Request): Promise<GuardResult> {
      const origin = request.headers.get("origin");
      if (origin !== null && !options.allowedOrigins.includes(origin)) {
        return refuse(403, "origin_not_allowed");
      }
      const retryAfter = allow(request.headers.get("cf-connecting-ip") ?? "unknown");
      if (retryAfter !== null) {
        return refuse(429, "rate_limited", { "retry-after": String(retryAfter) });
      }
      if (request.method === "GET" || request.method === "DELETE" || request.method === "HEAD") {
        return { ok: true, request };
      }
      const body = await readLimited(request, options.maxBytes);
      if (body === null) return refuse(413, "request_too_large");
      return { ok: true, request: new Request(request, { body }) };
    },
  };
}
