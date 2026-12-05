// Minimal typings for the Node APIs the scripts use. The repo has no @types/node (a new
// dependency needs approval), so this declares only what scripts/*.ts import, as tests/ does.
declare module "node:child_process" {
  export function spawnSync(
    command: string,
    args: string[],
    options: { cwd: string; encoding: "utf8"; input?: string; timeout?: number },
  ): { status: number | null; stdout: string; stderr: string };
}
declare module "node:fs" {
  export function mkdtempSync(prefix: string): string;
  export function existsSync(path: string): boolean;
  export function mkdirSync(path: string, options: { recursive: boolean }): string | undefined;
  export function readFileSync(path: string, encoding: "utf8"): string;
  export function rmSync(path: string, options: { recursive: boolean; force: boolean }): void;
  export function writeFileSync(path: string, data: string): void;
  export function appendFileSync(path: string, data: string): void;
}
declare module "node:os" {
  export function tmpdir(): string;
}
declare module "node:path" {
  export function dirname(path: string): string;
  export function basename(path: string, suffix?: string): string;
  export function join(...parts: string[]): string;
}
declare module "node:url" {
  export function fileURLToPath(url: URL): string;
}
declare const process: {
  argv: string[];
  exitCode: number | undefined;
  env: Record<string, string | undefined>;
};
interface ImportMeta {
  url: string;
}
