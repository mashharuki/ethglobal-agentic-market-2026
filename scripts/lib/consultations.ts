import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { normalizeFacts } from "../../apps/buyer-mcp/src/decision/facts.ts";
import type { LocalFacts } from "../../packages/shared/src/index.ts";
import { root } from "./articles.ts";

// The demo's consultations (the attachments and the question a developer gives Claude Code), the
// instruction for extracting facts from them, and a call to `claude -p` that returns those facts.
// Shared by the SC-009 check (scripts/check-extraction.ts) and the live scenarios
// (scripts/live-scenarios.ts). The model gets only the instructions and the attachments, in a
// temporary directory, with no access to this repository.

/** One model call should take well under this; a hung call is reported, not waited for. */
const RUN_TIMEOUT_MS = 180_000;

const inputs = join(root, "docs/demo/inputs");
const read = (...parts: string[]) => readFileSync(join(inputs, ...parts), "utf8").trimEnd();
/** S1, input A and input B share this question (fixed in the implementation plan). */
const QUESTION =
  "所有者で `cancelTimeLockExecution(txId)` を呼ぶと `NoPermission` になります。添付のコードと実行結果から、次に何を確認すればよいですか？　調査予算は0.01テストUSDCです";

/** The build-error consultation does not claim a permission error: its output is a compiler error. */
const BUILD_QUESTION =
  "`cancelTimeLockExecution(txId)` を呼ぶコードでエラーが出ています。添付のコードと出力から、次に何を確認すればよいですか？　調査予算は0.01テストUSDCです";

export interface Consultation {
  name: string;
  question: string;
  attachments: [string, string][];
  /** What the instructions should lead to. Reported, and a difference is flagged. */
  expected: LocalFacts;
}

const packageJson = read("package.json");
const runtimeAttachments: [string, string][] = [
  ["package.json", packageJson],
  ["call.ts", read("runtime", "call.ts")],
  ["runtime-error.txt", read("runtime", "runtime-error.txt")],
];
const base: LocalFacts = {
  errorKind: "runtime",
  method: "cancelTimeLockExecution",
  argumentShape: "bigint",
  errorName: "NoPermission",
  sdk: "@bloxchain/sdk",
  sdkVersion: "2.0.2",
};
export const CONSULTATIONS: Consultation[] = [
  {
    name: "runtime error (S1)",
    question: QUESTION,
    attachments: runtimeAttachments,
    expected: base,
  },
  {
    name: "build error (S2)",
    question: BUILD_QUESTION,
    attachments: [
      ["package.json", packageJson],
      ["call.ts", read("build-error", "call.ts")],
      ["compiler-output.txt", read("build-error", "compiler-output.txt")],
    ],
    expected: { ...base, errorKind: "build", argumentShape: "number", errorName: undefined },
  },
  {
    name: "input A (S3)",
    question: QUESTION,
    attachments: [...runtimeAttachments, ["permissions.txt", read("input-a", "permissions.txt")]],
    expected: {
      ...base,
      attachedPermissionFunctions: [
        "setText",
        "approveTimeLockExecution",
        "cancelTimeLockExecution",
      ],
    },
  },
  {
    name: "input B (S3)",
    question: QUESTION,
    attachments: [...runtimeAttachments, ["permissions.txt", read("input-b", "permissions.txt")]],
    expected: {
      ...base,
      attachedPermissionFunctions: ["approveTimeLockExecution", "cancelTimeLockExecution"],
    },
  },
];

/** Step 1 of the buyer instruction: how to extract the facts. */
function extractionInstructions(): string {
  const doc = readFileSync(join(root, "docs/demo/buyer-prompt.md"), "utf8");
  const start = doc.indexOf("1. 事実の抜き出し");
  const end = doc.indexOf("2. 記事の候補");
  if (start === -1 || end === -1) throw new Error("buyer-prompt.md: step 1 not found");
  return doc.slice(start, end).trim();
}

export function promptFor(c: Consultation): string {
  const files = c.attachments
    .map(([name, text]) => `### ${name}\n\`\`\`\n${text}\n\`\`\``)
    .join("\n\n");
  return [
    "次の相談から、事実だけを抜き出してください。",
    extractionInstructions(),
    "出力は、LocalFacts の JSON オブジェクト 1 つだけです（コードブロックも説明も付けない）。キーは errorKind、method、argumentShape、errorName、sdk、sdkVersion、attachedPermissionFunctions（文字列の配列）。分からない項目はキーごと省く。",
    `## 相談\n${c.question}\n\n## 添付\n${files}`,
  ].join("\n\n");
}

export function parseFacts(output: string): LocalFacts {
  const match = /\{[\s\S]*\}/.exec(output);
  if (match === null) throw new Error("no JSON object in the model output");
  try {
    return normalizeFacts(JSON.parse(match[0]));
  } catch (error) {
    const issues = (error as { issues?: { path: (string | number)[] }[] }).issues;
    if (Array.isArray(issues)) {
      throw new Error(
        `facts are not in the agreed shape (problem fields: ${issues.map((i) => i.path.join(".")).join(", ")})`,
      );
    }
    throw error;
  }
}

/** First non-empty line of a command's output, cut short, for an error message. */
const firstLine = (text: string): string =>
  (text.split("\n").find((l) => l.trim() !== "") ?? "").trim().slice(0, 160);

export const canonical = (facts: LocalFacts): string =>
  JSON.stringify(facts, Object.keys(facts).sort());

/** Starts a fresh temporary working directory for model calls. */
export const newWorkDir = (name: string): string => mkdtempSync(join(tmpdir(), `${name}-`));

export type ClaudeRun =
  | { ok: true; stdout: string; seconds: number }
  | { ok: false; error: string; seconds: number };

/** Runs `claude -p` once with the prompt on stdin. */
export function runClaude(prompt: string, cwd: string): ClaudeRun {
  const started = Date.now();
  const run = spawnSync("claude", ["-p"], {
    cwd,
    encoding: "utf8",
    input: prompt,
    timeout: RUN_TIMEOUT_MS,
  });
  const seconds = Math.round((Date.now() - started) / 1000);
  if (run.status === 0) return { ok: true, stdout: run.stdout, seconds };
  const detail = firstLine(run.stderr) || firstLine(run.stdout);
  // status is null when the run timed out or the command was not found; 143 is SIGTERM
  const what =
    run.status === null || run.status === 143
      ? "did not finish (timeout or not found)"
      : `exited with ${run.status}`;
  return { ok: false, error: `claude ${what}${detail ? `: ${detail}` : ""}`, seconds };
}
