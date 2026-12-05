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

import { appendFileSync, existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { normalizeFacts } from "../apps/buyer-mcp/src/decision/facts.ts";
import { root } from "./lib/articles.ts";
import {
  CONSULTATIONS,
  canonical,
  newWorkDir,
  parseFacts,
  promptFor,
  runClaude,
} from "./lib/consultations.ts";

const args = process.argv.slice(2);
const execute = args.includes("--execute");
const runsAt = args.indexOf("--runs");
const RUNS = runsAt === -1 ? 5 : Number(args[runsAt + 1]);
if (!Number.isInteger(RUNS) || RUNS < 1) throw new Error("--runs must be a positive integer");

const onlyAt = args.indexOf("--only");
const ONLY = onlyAt === -1 ? null : (args[onlyAt + 1] ?? "").toLowerCase();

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
  const work = newWorkDir("check-extraction");
  const rows: string[] = [];
  let allStable = true;
  for (const c of selected) {
    const results: string[] = [];
    const errors: string[] = [];
    for (let i = 0; i < RUNS; i += 1) {
      console.log(`  ${c.name}: run ${i + 1}/${RUNS} ...`);
      const run = runClaude(promptFor(c), work);
      console.log(`  ${c.name}: run ${i + 1}/${RUNS} finished in ${run.seconds}s`);
      if (!run.ok) {
        errors.push(`run ${i + 1}: ${run.error}`);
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
