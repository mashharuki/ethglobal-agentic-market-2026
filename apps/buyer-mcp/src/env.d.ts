// The repo has no @types/node (a new dependency needs approval), so this declares only the part of
// Node's `process` that the buyer MCP reads.
declare const process: { env: Record<string, string | undefined> };
