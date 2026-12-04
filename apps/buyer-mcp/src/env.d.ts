// The repo has no @types/node (a new dependency needs approval), so this declares only the parts
// of Node that the buyer MCP uses.
declare const process: { env: Record<string, string | undefined> };
declare module "node:fs/promises" {
  export function readFile(path: string, encoding: "utf8"): Promise<string>;
  export function appendFile(path: string, data: string, encoding: "utf8"): Promise<void>;
  export function mkdir(path: string, options: { recursive: boolean }): Promise<string | undefined>;
}
declare module "node:path" {
  export function dirname(path: string): string;
}
