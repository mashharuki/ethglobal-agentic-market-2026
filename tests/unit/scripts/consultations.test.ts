import { describe, expect, it } from "vitest";
import {
  CONSULTATIONS,
  canonical,
  parseFacts,
  promptFor,
} from "../../../scripts/lib/consultations";

// The demo's four consultations and how the facts are read back from the model (T050a, T076).

describe("consultations", () => {
  it("has the four demo consultations, each with the attachments the extraction needs", () => {
    expect(CONSULTATIONS.map((c) => c.name)).toEqual([
      "runtime error (S1)",
      "build error (S2)",
      "input A (S3)",
      "input B (S3)",
    ]);
    for (const c of CONSULTATIONS) {
      expect(c.attachments.map(([n]) => n)).toContain("package.json");
      expect(c.attachments.every(([, text]) => text.length > 0)).toBe(true);
    }
  });

  it("puts the instruction, the question and every attachment into the prompt, and no repository path", () => {
    for (const c of CONSULTATIONS) {
      const prompt = promptFor(c);
      expect(prompt).toContain("事実の抜き出し");
      expect(prompt).toContain(c.question);
      for (const [name, text] of c.attachments) {
        expect(prompt).toContain(`### ${name}`);
        expect(prompt).toContain(text);
      }
      expect(prompt).not.toContain("/Users/");
    }
  });

  it("does not let the build-error question claim a permission error", () => {
    const build = CONSULTATIONS.find((c) => c.name.startsWith("build"));
    expect(build?.question).not.toContain("NoPermission");
  });
});

describe("parseFacts", () => {
  const json =
    '{"errorKind":"runtime","method":" CancelTimeLockExecution","sdk":"@Bloxchain/SDK","sdkVersion":"2.0.2"}';

  it("reads the JSON object even when the model adds words around it, and normalizes it", () => {
    const facts = parseFacts(`はい、抜き出しました。\n${json}\n以上です。`);
    expect(facts).toMatchObject({ method: "canceltimelockexecution", sdk: "@bloxchain/sdk" });
  });

  it("gives the same canonical text for the same facts in any key order", () => {
    const a = canonical(parseFacts(json));
    const b = canonical(
      parseFacts(
        '{"sdkVersion":"2.0.2","sdk":"@bloxchain/sdk","method":"canceltimelockexecution","errorKind":"runtime"}',
      ),
    );
    expect(a).toBe(b);
  });

  it("names the missing fields instead of dumping the validation error, and rejects text without JSON", () => {
    expect(() => parseFacts('{"errorKind":"runtime"}')).toThrow(/sdk/);
    expect(() => parseFacts("no json here")).toThrow(/no JSON/);
  });
});
