import { describe, expect, it } from "vitest";
import { validateManuscript } from "../../../packages/shared/src/index";

const valid = {
  title: "所有者なのに NoPermission",
  markdown: "# 本文\n",
  priceAtomic: "10000",
  conditions: {
    sdk: "@bloxchain/sdk",
    sdkVersion: "2.0.2",
    environment: "Ethereum Sepolia",
    operation: "cancelTimeLockExecution(txId)",
    evidenceKinds: ["実行前の試算の失敗理由"],
    exclusions: ["ビルドの失敗"],
  },
};

describe("validateManuscript (FR-002)", () => {
  it("accepts a complete manuscript, with an empty list of exclusions", () => {
    expect(validateManuscript(valid)).toEqual({ ok: true, manuscript: valid });
    expect(
      validateManuscript({ ...valid, conditions: { ...valid.conditions, exclusions: [] } }).ok,
    ).toBe(true);
  });

  it("lists every missing item, so the author can fix them in one go", () => {
    const result = validateManuscript({
      title: " ",
      markdown: "",
      priceAtomic: "free",
      conditions: { sdk: "x", evidenceKinds: [] },
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.missing).toEqual([
        "title",
        "markdown",
        "priceAtomic",
        "conditions.sdkVersion",
        "conditions.environment",
        "conditions.operation",
        "conditions.evidenceKinds",
        "conditions.exclusions",
      ]);
    }
  });

  it("treats a missing conditions object as every condition missing", () => {
    const result = validateManuscript({ title: "t", markdown: "m", priceAtomic: "1" });
    expect(!result.ok && result.missing.filter((m) => m.startsWith("conditions."))).toHaveLength(6);
  });

  it("rejects a price that is zero or not whole atomic units", () => {
    for (const price of ["0", "-5", "1.5", "１０", 10000]) {
      const result = validateManuscript({ ...valid, priceAtomic: price });
      expect(!result.ok && result.missing).toEqual(["priceAtomic"]);
    }
  });

  it("rejects anything that is not an object, and blank list items", () => {
    expect(validateManuscript(null).ok).toBe(false);
    expect(validateManuscript("text").ok).toBe(false);
    const blank = validateManuscript({
      ...valid,
      conditions: { ...valid.conditions, evidenceKinds: ["ok", " "] },
    });
    expect(!blank.ok && blank.missing).toEqual(["conditions.evidenceKinds"]);
  });

  it("drops fields it does not know instead of storing them", () => {
    const result = validateManuscript({
      ...valid,
      admin: true,
      conditions: { ...valid.conditions, extra: 1 },
    });
    expect(result.ok && result.manuscript).toEqual(valid);
  });
});
