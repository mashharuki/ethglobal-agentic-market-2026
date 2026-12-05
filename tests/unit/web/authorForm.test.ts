import { describe, expect, it } from "vitest";
import {
  buildManuscript,
  formFromSaved,
  missingLabel,
  parseLines,
  toAtomic,
} from "../../../apps/web/src/author/form";

describe("price: test USDC with six decimals, without floating point", () => {
  it("converts whole and fractional amounts", () => {
    expect(toAtomic("0.01")).toBe("10000");
    expect(toAtomic("1")).toBe("1000000");
    expect(toAtomic(" 12.5 ")).toBe("12500000");
    expect(toAtomic("0.000001")).toBe("1");
  });
  it("refuses anything that is not a positive amount with at most six decimals", () => {
    for (const bad of ["", "0", "0.0000001", "-1", "1e3", "abc", "1,5", "１"])
      expect(toAtomic(bad)).toBeNull();
  });
});

describe("list fields: one item per line", () => {
  it("drops blank lines and surrounding spaces", () => {
    expect(parseLines(" a \n\n b\n  \n")).toEqual(["a", "b"]);
    expect(parseLines("")).toEqual([]);
  });
});

describe("buildManuscript", () => {
  const form = {
    title: " 題名 ",
    markdown: "# 本文",
    price: "0.01",
    sdk: "@bloxchain/sdk",
    sdkVersion: "2.0.2",
    environment: "Sepolia",
    operation: "cancelTimeLockExecution(txId)",
    evidenceKinds: "試算の失敗理由\n成功した取引",
    exclusions: "ビルドの失敗\n",
  };
  it("turns the form into the manuscript the API takes", () => {
    expect(buildManuscript(form)).toEqual({
      title: " 題名 ",
      markdown: "# 本文",
      priceAtomic: "10000",
      conditions: {
        sdk: "@bloxchain/sdk",
        sdkVersion: "2.0.2",
        environment: "Sepolia",
        operation: "cancelTimeLockExecution(txId)",
        evidenceKinds: ["試算の失敗理由", "成功した取引"],
        exclusions: ["ビルドの失敗"],
      },
    });
  });
  it("keeps an unusable price visible to the check (it is sent as an empty price)", () => {
    expect(buildManuscript({ ...form, price: "abc" }).priceAtomic).toBe("");
  });
});

describe("missingLabel", () => {
  it("names a missing item in the author's words", () => {
    expect(missingLabel("conditions.sdkVersion")).toBe("対象 SDK の版");
    expect(missingLabel("priceAtomic")).toBe("価格");
    expect(missingLabel("conditions.exclusions")).toBe("対象外");
  });
  it("falls back to the item's own name", () => {
    expect(missingLabel("something.else")).toBe("something.else");
  });
});

describe("revising starts from what is saved", () => {
  const saved = {
    title: "題名",
    markdown: "## 本文",
    priceAtomic: "20000",
    conditions: {
      sdk: "@bloxchain/sdk",
      sdkVersion: "2.0.2",
      environment: "Ethereum Sepolia",
      operation: "cancelTimeLockExecution(txId)",
      evidenceKinds: ["試算の失敗理由", "成功した取引"],
      exclusions: ["ビルドの失敗"],
    },
  };

  it("fills every field, with the price in test USDC and one list item per line", () => {
    expect(formFromSaved(saved)).toEqual({
      title: "題名",
      markdown: "## 本文",
      price: "0.02",
      sdk: "@bloxchain/sdk",
      sdkVersion: "2.0.2",
      environment: "Ethereum Sepolia",
      operation: "cancelTimeLockExecution(txId)",
      evidenceKinds: "試算の失敗理由\n成功した取引",
      exclusions: "ビルドの失敗",
    });
  });

  it("gives back the same manuscript when it is saved again unchanged", () => {
    expect(buildManuscript(formFromSaved(saved))).toEqual(saved);
  });
});
