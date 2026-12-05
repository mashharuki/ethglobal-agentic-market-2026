// SC-009: the four consultations of the demo (runtime error, build error, input A, input B) are each
// run several times through Claude Code, from the extraction of facts, and the extracted LocalFacts
// must be the same every time. A consultation whose facts differ is not used in the demo: fix its
// input and run again (T050a).
//
//   node scripts/check-extraction.ts             show what would run (no model is called)
//   node scripts/check-extraction.ts --execute   run `claude -p` 4 x 5 times and append the result
//                                                to docs/demo/test-log.md
//   --runs <n>  repetitions per consultation (default 5)
//   --only <text>  run only the consultations whose name contains this text (e.g. "input B")
//
// This calls a model, so it is NOT part of `pnpm check`. It needs the `claude` CLI on the PATH. The
// model gets only the extraction instructions and the attachments, in a temporary directory, with no
// access to this repository. The instructions are read from docs/demo/buyer-prompt.md (step 1).

import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { normalizeFacts } from "../apps/buyer-mcp/src/decision/facts.ts";
import type { LocalFacts } from "../packages/shared/src/index.ts";
import { root } from "./lib/articles.ts";

const args = process.argv.slice(2);
const execute = args.includes("--execute");
const runsAt = args.indexOf("--runs");
const RUNS = runsAt === -1 ? 5 : Number(args[runsAt + 1]);
if (!Number.isInteger(RUNS) || RUNS < 1) throw new Error("--runs must be a positive integer");

/** One model call should take well under this; a hung call is reported, not waited for. */
const RUN_TIMEOUT_MS = 180_000;

const onlyAt = args.indexOf("--only");
const ONLY = onlyAt === -1 ? null : (args[onlyAt + 1] ?? "").toLowerCase();

const inputs = join(root, "docs/demo/inputs");
const read = (...parts: string[]) => readFileSync(join(inputs, ...parts), "utf8").trimEnd();
/** S1, input A and input B share this question (fixed in the implementation plan). */
const QUESTION =
  "所有者で `cancelTimeLockExecution(txId)` を呼ぶと `NoPermission` になります。添付のコードと実行結果から、次に何を確認すればよいですか？　調査予算は0.01テストUSDCです";

/** The build-error consultation does not claim a permission error: its output is a compiler error. */
const BUILD_QUESTION =
  "`cancelTimeLockExecution(txId)` を呼ぶコードでエラーが出ています。添付のコードと出力から、次に何を確認すればよいですか？　調査予算は0.01テストUSDCです";

interface Consultation {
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
const CONSULTATIONS: Consultation[] = [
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

function promptFor(c: Consultation): string {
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

function parseFacts(output: string): LocalFacts {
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

const canonical = (facts: LocalFacts): string => JSON.stringify(facts, Object.keys(facts).sort());

function main(): void {
  const selected = CONSULTATIONS.filter(
    (c) => ONLY === null || c.name.toLowerCase().includes(ONLY),
  );
  if (selected.length === 0) throw new Error(`--only matches no consultation: ${ONLY}`);
  if (!execute) {
    for (const c of selected) {
      console.log(`${c.name}: ${RUNS} runs, ${c.attachments.map(([n]) => n).join(" + ")}`);
    }
    console.log("plan only: no model was called (use --execute)");
    return;
  }
  const selected = CONSULTATIONS.filter(
    (c) => ONLY === null || c.name.toLowerCase().includes(ONLY),
  );
  if (selected.length === 0) throw new Error(`--only matches no consultation: ${ONLY}`);
  const work = mkdtempSync(join(tmpdir(), "check-extraction-"));
  const rows: string[] = [];
  let allStable = true;
  for (const c of selected) {
    const results: string[] = [];
    const errors: string[] = [];
    for (let i = 0; i < RUNS; i += 1) {
      const started = Date.now();
      console.log(`  ${c.name}: run ${i + 1}/${RUNS} ...`);
      const run = spawnSync("claude", ["-p"], {
        cwd: work,
        encoding: "utf8",
        input: promptFor(c),
        timeout: RUN_TIMEOUT_MS,
      });
      console.log(
        `  ${c.name}: run ${i + 1}/${RUNS} finished in ${Math.round((Date.now() - started) / 1000)}s`,
      );
      // 143 = the child was stopped by SIGTERM (the timeout, or a sleeping machine)
      if (run.status !== 0) {
        // status is null when the run timed out or the command was not found
        errors.push(
          `run ${i + 1}: claude ${run.status === null || run.status === 143 ? "did not finish (timeout or not found)" : `exited with ${run.status}`}${firstLine(run.stderr) || firstLine(run.stdout) ? `: ${firstLine(run.stderr) || firstLine(run.stdout)}` : ""}`,
        );
        continue;
      }
      try {
        results.push(canonical(parseFacts(run.stdout)));
      } catch (error) {
        errors.push(`run ${i + 1}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    const distinct = [...new Set(results)];
    const stable = errors.length === 0 && distinct.length === 1;
    const matchesExpected = stable && distinct[0] === canonical(normalizeFacts(c.expected));
    allStable &&= stable;
    console.log(
      `${c.name}: ${stable ? "STABLE" : "NOT STABLE"} (${results.length}/${RUNS} parsed, ${distinct.length} distinct); as expected: ${matchesExpected}`,
    );
    for (const d of distinct) console.log(`   ${d}`);
    for (const e of errors) console.log(`   ${e}`);
    rows.push(
      `- ${c.name}: ${stable ? "stable" : "NOT stable"} (${results.length}/${RUNS} parsed, ${distinct.length} distinct); matches the expected facts: ${matchesExpected}`,
    );
  }
  const logPath = join(root, "docs/demo/test-log.md");
  if (!existsSync(logPath)) writeFileSync(logPath, "# Live test log\n");
  appendFileSync(
    logPath,
    `\n## SC-009 extraction check ${new Date().toISOString()}\n\n${rows.join("\n")}\n`,
  );
  console.log("appended to docs/demo/test-log.md");
  process.exitCode = allStable ? 0 : 1;
}

main();
