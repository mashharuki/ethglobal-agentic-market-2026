import { describe, expect, it } from "vitest";
import { safeErrorText } from "../../../scripts/lib/safe-error";

describe("safeErrorText", () => {
  it("hides RPC URLs (they carry API keys) and calldata", () => {
    const error = new Error(
      `bad\nURL: https://eth-sepolia.g.alchemy.com/v2/SECRETKEY\ndata: 0x${"ab".repeat(60)}`,
    );
    expect(safeErrorText(error)).toBe("bad");
    const inline = new Error(
      `failed at https://eth-sepolia.g.alchemy.com/v2/SECRETKEY with 0x${"cd".repeat(60)}`,
    );
    expect(safeErrorText(inline)).not.toContain("SECRETKEY");
    expect(safeErrorText(inline)).toContain("<url>");
    expect(safeErrorText(inline)).not.toContain("cdcdcd");
  });
  it("prefers viem's short message and handles non-errors", () => {
    expect(safeErrorText(Object.assign(new Error("long\nstuff"), { shortMessage: "short" }))).toBe(
      "short",
    );
    expect(safeErrorText("plain")).toBe("plain");
  });
});
