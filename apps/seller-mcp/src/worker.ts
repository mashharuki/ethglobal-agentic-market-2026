// FetchDog seller MCP (Cloudflare Workers).
// The /mcp endpoint (McpAgent with get_preview, get_quote, ask_scope) is implemented in T034.
export default {
  fetch(): Response {
    return new Response("Not implemented", { status: 501 });
  },
};
