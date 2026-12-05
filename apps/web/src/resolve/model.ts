import { hederaIdFromLongZeroAddress, type ResolveOutcome } from "@fetchdog/shared";
import { type Translate, translatorFor } from "../i18n/translate.ts";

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

export function describeResolution(
  outcome: ResolveOutcome,
  t: Translate = translatorFor("ja"),
): ResolutionView {
  if (outcome.kind === "invalid_name") {
    return {
      rows: [],
      summary: t("model.invalid"),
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
        detail: t("model.missingDetail"),
      })),
      summary: t("model.missingSummary", { list: outcome.missing.join(t("list.sep")) }),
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
      label: t("model.endpoint"),
      value: r.mcpEndpoint,
      status: "ok",
      detail: "agent-endpoint[mcp]",
    },
    {
      id: "payTo",
      label: t("model.payTo"),
      value: `${r.payTo.hederaAccountId}（${r.payTo.evmAddress}）`,
      status: "ok",
      detail: "addr（coinType 0x80000128）",
      href: `${HASHSCAN}/account/${r.payTo.hederaAccountId}`,
    },
    {
      id: "asset",
      label: t("model.asset"),
      value: tokenId === null ? r.paymentPreference.asset : t("model.assetValue", { id: tokenId }),
      status: tokenId === null ? "fail" : "ok",
      detail: "payment-preference",
      ...(tokenId !== null && { href: `${HASHSCAN}/token/${tokenId}` }),
    },
    {
      id: "ensToRegistry",
      label: t("model.ensToRegistry"),
      value: `agentId ${r.identity.agentId}`,
      ...check(
        r.identity.ensToRegistry,
        t("model.ensToRegistry.ok"),
        t("model.ensToRegistry.fail"),
      ),
    },
    {
      id: "registryToEns",
      label: t("model.registryToEns"),
      value: `agentId ${r.identity.agentId}`,
      ...check(
        r.identity.registryToEns,
        t("model.registryToEns.ok"),
        t("model.registryToEns.fail"),
      ),
    },
    {
      id: "walletMatchesPayTo",
      label: t("model.wallet"),
      value: r.payTo.hederaAccountId,
      ...check(r.identity.walletMatchesPayTo, t("model.wallet.ok"), t("model.wallet.fail")),
    },
  ];
  const allOk = rows.every((row) => row.status === "ok");
  return {
    rows,
    allOk,
    summary: allOk ? t("model.summary.ok") : t("model.summary.ng"),
  };
}
