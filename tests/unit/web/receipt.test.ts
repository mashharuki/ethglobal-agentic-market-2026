import { describe, expect, it } from "vitest";
import { formatUsdc, isValidReceipt, type Receipt } from "../../../apps/web/src/receipt/receipt";

const receipt: Receipt = {
  quote: "権限の追加は上書きではない。",
  title: "t",
  version: 1,
  author: "alice.fetchdog.example.eth",
  priceAtomic: "10000",
  bodySha256: "a".repeat(64),
  hcs: { topicId: "0.0.1002", sequence: 1 },
  transactionId: "0.0.5005-1796400000-000000001",
};

describe("receipt", () => {
  it("shows test USDC in whole units without float arithmetic", () => {
    expect(formatUsdc("10000")).toBe("0.01");
    expect(formatUsdc("1000000")).toBe("1");
    expect(formatUsdc("0")).toBe("0");
    expect(formatUsdc("123456")).toBe("0.123456");
  });

  it("accepts a well-formed receipt", () => {
    expect(isValidReceipt(receipt)).toBe(true);
  });

  it("rejects anything that is not a receipt: missing title, bad hash, bad ids", () => {
    expect(isValidReceipt({ ...receipt, quote: "" })).toBe(true);
    expect(isValidReceipt({ ...receipt, title: " " })).toBe(false);
    expect(isValidReceipt({ ...receipt, bodySha256: "xyz" })).toBe(false);
    expect(isValidReceipt({ ...receipt, transactionId: "javascript:alert(1)" })).toBe(false);
    expect(isValidReceipt({ ...receipt, hcs: { topicId: "../x", sequence: 1 } })).toBe(false);
    expect(isValidReceipt({ ...receipt, version: 0 })).toBe(false);
  });
});
