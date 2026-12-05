import { Heading, Stack, Text, Wrapper } from "lism-css/react";
import { useEffect, useState } from "react";
import { config } from "../config.ts";
import { formatUsdc } from "../receipt/receipt.ts";
import { VersionHistory } from "../receipt/VersionHistory.tsx";

// One article version, as a buyer's AI sees it before paying: the verification conditions, the price,
// the version and the HCS record that fixes it. The paid body (arguments, before and after, logs,
// the quotable line) is not here; it comes with the purchase (FR-003).

interface Preview {
  id: string;
  version: number;
  title: string;
  sellerEnsName: string;
  conditions: {
    sdk: string;
    sdkVersion: string;
    environment: string;
    operation: string;
    evidenceKinds: string[];
    exclusions: string[];
  };
  priceAtomic: string;
  bodySha256: string;
  hcs: { topicId: string; sequence: number };
}

const HASHSCAN = "https://hashscan.io/testnet";

export function ArticleDetail({ articleId, version }: { articleId: string; version: number }) {
  const [state, setState] = useState<
    { kind: "loading" } | { kind: "done"; preview: Preview } | { kind: "missing" }
  >({
    kind: "loading",
  });

  useEffect(() => {
    fetch(`${config.apiBaseUrl}/api/articles/${encodeURIComponent(articleId)}/versions/${version}`)
      .then((r) =>
        r.ok ? (r.json() as Promise<Preview>) : Promise.reject(new Error(String(r.status))),
      )
      .then((preview) => setState({ kind: "done", preview }))
      .catch(() => setState({ kind: "missing" }));
  }, [articleId, version]);

  return (
    <Wrapper contentSize="s" p="30">
      <Stack g="20">
        <a href="./">← 記事の一覧へ</a>
        {state.kind === "loading" && <Text>読み込み中…</Text>}
        {state.kind === "missing" && (
          <Text>この版は見つかりません（販売中でない、または記録の確認がまだです）。</Text>
        )}
        {state.kind === "done" && <Detail preview={state.preview} />}
        {state.kind === "done" && <VersionHistory articleId={articleId} current={version} />}
      </Stack>
    </Wrapper>
  );
}

function Detail({ preview: p }: { preview: Preview }) {
  const rows: [string, React.ReactNode][] = [
    ["対象の SDK", `${p.conditions.sdk} ${p.conditions.sdkVersion}`],
    ["環境", p.conditions.environment],
    ["対象の操作", p.conditions.operation],
    ["証拠の種類", p.conditions.evidenceKinds.join("、")],
    ["対象外", p.conditions.exclusions.length === 0 ? "なし" : p.conditions.exclusions.join(" / ")],
    ["価格", `${formatUsdc(p.priceAtomic)} テスト USDC`],
    ["版", p.version],
    ["著者", p.sellerEnsName],
  ];
  return (
    <Stack g="15">
      <Heading level="1" fz="xl">
        {p.title}
      </Heading>
      <Text c="text-2" fz="s">
        無料で見られるのは、この記事が何を確かめたか（検証条件）です。実際の引数・変更前後の設定・ログ・引用できる行は、購入後の本文にあります。
      </Text>
      <dl style={{ margin: 0 }}>
        {rows.map(([label, value]) => (
          <div key={label} style={{ padding: "6px 0", borderBottom: "1px solid #e5e4e7" }}>
            <dt style={{ fontSize: "0.85em", opacity: 0.7 }}>{label}</dt>
            <dd style={{ margin: 0 }}>{value}</dd>
          </div>
        ))}
      </dl>
      <Stack g="5" fz="s">
        <Text c="text-2">
          版の記録（HCS）：本文のハッシュが、誰でも照合できる形で記録されています。
        </Text>
        <code>{p.bodySha256}</code>
        <a href={`${HASHSCAN}/topic/${p.hcs.topicId}`} target="_blank" rel="noreferrer noopener">
          記録 #{p.hcs.sequence}（HashScan）
        </a>
      </Stack>
      <Text fz="s">
        買うのは、あなたの AI です。AI
        は検証条件と手元のコードを照合して、買う・聞き返す・見送るを決めます。
      </Text>
    </Stack>
  );
}
