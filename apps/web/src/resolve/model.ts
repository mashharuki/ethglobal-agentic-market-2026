import { hederaIdFromLongZeroAddress, type ResolveOutcome } from "@fetchdog/shared";

// What the name-resolution page shows, as plain data: one row per thing the buyer checks before it
// signs, each ok, failed or missing. When records are missing, the rows name them instead of
// showing a half-filled result (US5 AS1, Edge Cases: a name with missing records).

export type RowStatus = "ok" | "fail" | "missing";

interface ResolutionRow {
  id: string;
  label: string;
  value: string | null;
  status: RowStatus;
  detail?: string;
  href?: string;
}

export interface ResolutionView {
  rows: ResolutionRow[];
  summary: string;
  allOk: boolean;
}

const HASHSCAN = "https://hashscan.io/testnet";

export function describeResolution(outcome: ResolveOutcome): ResolutionView {
  if (outcome.kind === "invalid_name") {
    return {
      rows: [],
      summary: "この名前は読めません。ENS の名前（例：alice.fetchdog.eth）を入力してください。",
      allOk: false,
    };
  }
  if (outcome.kind === "incomplete") {
    return {
      rows: outcome.missing.map((id) => ({
        id,
        label: id,
        value: null,
        status: "missing" as const,
        detail: "ENS にこの記録がありません。買い手はここで止まり、署名しません。",
      })),
      summary: `欠けている記録：${outcome.missing.join("、")}`,
      allOk: false,
    };
  }
  const r = outcome.resolution;
  const tokenId = hederaIdFromLongZeroAddress(r.paymentPreference.asset);
  const check = (ok: boolean, okText: string, failText: string) => ({
    status: (ok ? "ok" : "fail") as RowStatus,
    detail: ok ? okText : failText,
  });
  const rows: ResolutionRow[] = [
    {
      id: "endpoint",
      label: "販売の窓口",
      value: r.mcpEndpoint,
      status: "ok",
      detail: "agent-endpoint[mcp]",
    },
    {
      id: "payTo",
      label: "受け取り先",
      value: `${r.payTo.hederaAccountId}（${r.payTo.evmAddress}）`,
      status: "ok",
      detail: "addr（coinType 0x80000128）",
      href: `${HASHSCAN}/account/${r.payTo.hederaAccountId}`,
    },
    {
      id: "asset",
      label: "受け取る資産",
      value:
        tokenId === null ? r.paymentPreference.asset : `テスト USDC（${tokenId}、Hedera Testnet）`,
      status: tokenId === null ? "fail" : "ok",
      detail: "payment-preference",
      ...(tokenId !== null && { href: `${HASHSCAN}/token/${tokenId}` }),
    },
    {
      id: "ensToRegistry",
      label: "ENS → 登録簿",
      value: `agentId ${r.identity.agentId}`,
      ...check(
        r.identity.ensToRegistry,
        "ENS の agent-registration が登録簿を指している",
        "ENS に agent-registration の記録がない",
      ),
    },
    {
      id: "registryToEns",
      label: "登録簿 → ENS",
      value: `agentId ${r.identity.agentId}`,
      ...check(
        r.identity.registryToEns,
        "ERC-8004 の登録ファイルが、この ENS 名を指している",
        "登録ファイルが、この ENS 名を指していない",
      ),
    },
    {
      id: "walletMatchesPayTo",
      label: "財布の一致",
      value: r.payTo.hederaAccountId,
      ...check(
        r.identity.walletMatchesPayTo,
        "登録簿の財布 ＝ ENS の受け取り先",
        "登録簿の財布が ENS の受け取り先と違う",
      ),
    },
  ];
  const allOk = rows.every((row) => row.status === "ok");
  return {
    rows,
    allOk,
    summary: allOk
      ? "すべて一致しました。買い手は、この名前から安全に支払えます。"
      : "一致しない項目があります。買い手は署名せずに止まります。",
  };
}
