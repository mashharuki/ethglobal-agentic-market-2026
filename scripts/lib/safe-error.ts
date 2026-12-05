/**
 * Error text that is safe to print: URLs (RPC endpoints carry API keys in their path) and long hex
 * blobs (calldata) are replaced. viem puts both into its error messages.
 */
export function safeErrorText(error: unknown): string {
  const text =
    error instanceof Error
      ? ((error as { shortMessage?: string }).shortMessage ?? error.message)
      : String(error);
  return (
    text
      .replace(/https?:\/\/\S+/g, "<url>")
      .replace(/0x[0-9a-fA-F]{80,}/g, "0x<data>")
      .split("\n")[0] ?? ""
  );
}
