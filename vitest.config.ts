import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Run the OAuth provider through Vitest so the protocol test can stub the Workers runtime.
    server: { deps: { inline: ["@cloudflare/workers-oauth-provider"] } },
  },
});
