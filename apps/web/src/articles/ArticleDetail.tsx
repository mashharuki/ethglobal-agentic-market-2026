import { Box, Cluster, Flex, Stack, Text, WithSide } from "lism-css/react";
import { useEffect, useState } from "react";
import { config } from "../config.ts";
import { formatUsdc } from "../receipt/receipt.ts";
import { VersionHistory } from "../receipt/VersionHistory.tsx";
import { Avatar, vars } from "../ui/parts.tsx";
import { SiteShell } from "../ui/Shell.tsx";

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
    <SiteShell>
      <Stack g="40">
        <nav className="c--crumb" aria-label="パンくず">
          <a href="./">FetchDog</a>
          <span>/</span>
          <a href="./#articles">記事</a>
          {state.kind === "done" && (
            <>
              <span>/</span>
              <span>版 {state.preview.version}</span>
            </>
          )}
        </nav>
        {state.kind === "loading" && (
          <Stack g="20">
            <div className="c--skeleton" />
            <div className="c--skeleton" />
          </Stack>
        )}
        {state.kind === "missing" && (
          <div className="c--empty">
            この版は見つかりません（販売中でない、または記録の確認がまだです）。
            <div style={{ marginBlockStart: "var(--s20)" }}>
              <a className="b--btn" href="./#articles">
                ← 記事の一覧へ
              </a>
            </div>
          </div>
        )}
        {state.kind === "done" && <Detail preview={state.preview} />}
        {state.kind === "done" && <VersionHistory articleId={articleId} current={version} />}
      </Stack>
    </SiteShell>
  );
}

function Fact({
  i,
  icon,
  label,
  children,
}: {
  i: number;
  icon: string;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="c--fact b--card" style={vars({ "--i": i })}>
      <div className="c--fact_label">
        <i aria-hidden="true">{icon}</i>
        {label}
      </div>
      {children}
    </div>
  );
}

function Detail({ preview: p }: { preview: Preview }) {
  return (
    <WithSide sideW="21rem" mainW="55%" g="40" ai="start">
      <Stack g="35">
        <Stack g="20" className="c--articleHead">
          <Cluster g="10">
            <span className="b--chip b--chip--ok">✓ 検証済み</span>
            <span className="b--chip b--chip--mono">
              {p.conditions.sdk} {p.conditions.sdkVersion}
            </span>
            <span className="b--chip b--chip--mono">版 {p.version}</span>
          </Cluster>
          <h1>{p.title}</h1>
          <Flex g="15" ai="center" fxw="wrap">
            <Avatar name={p.sellerEnsName} large />
            <Stack g="5">
              <Text fw="bold">{p.sellerEnsName}</Text>
              <Text fz="xs" c="text-2">
                ENS の名前で見つかる著者
              </Text>
            </Stack>
          </Flex>
          <div className="c--notice c--notice--soft">
            無料で見られるのは、この記事が<strong>何を確かめたか</strong>
            （検証条件）です。実際の引数・変更前後の設定・ログ・引用できる行は、購入後の本文にあります。
          </div>
        </Stack>

        <div className="c--facts">
          <Fact i={0} icon="◆" label="対象の SDK">
            <Text fw="bold">
              {p.conditions.sdk}{" "}
              <span className="b--chip b--chip--mono">{p.conditions.sdkVersion}</span>
            </Text>
          </Fact>
          <Fact i={1} icon="☁" label="環境">
            <Text>{p.conditions.environment}</Text>
          </Fact>
          <Fact i={2} icon="ƒ" label="対象の操作">
            <Text>{p.conditions.operation}</Text>
          </Fact>
          <Fact i={3} icon="✓" label="証拠の種類">
            <Cluster g="10">
              {p.conditions.evidenceKinds.map((kind) => (
                <span key={kind} className="b--chip b--chip--ok">
                  {kind}
                </span>
              ))}
            </Cluster>
          </Fact>
          <Fact i={4} icon="⊘" label="対象外">
            {p.conditions.exclusions.length === 0 ? (
              <Text c="text-2">なし</Text>
            ) : (
              <Stack g="10">
                {p.conditions.exclusions.map((item) => (
                  <span key={item} className="b--chip b--chip--ng" style={{ whiteSpace: "normal" }}>
                    {item}
                  </span>
                ))}
              </Stack>
            )}
          </Fact>
        </div>

        <Stack g="15" className="c--fact b--card">
          <div className="c--fact_label">
            <i aria-hidden="true">#</i>版の記録（HCS）
          </div>
          <Text fz="s" c="text-2">
            本文のハッシュが、誰でも照合できる形で記録されています。
          </Text>
          <code>{p.bodySha256}</code>
          <div>
            <a
              className="b--btn b--btn--sm"
              href={`${HASHSCAN}/topic/${p.hcs.topicId}`}
              target="_blank"
              rel="noreferrer noopener"
            >
              記録 #{p.hcs.sequence}（HashScan）↗
            </a>
          </div>
        </Stack>
      </Stack>

      <Box isSide>
        <aside className="c--buyBox b--card" aria-label="この記事の買い方">
          <div className="c--buyBox_top">
            <Stack g="10">
              <Text fz="xs" fw="bold" style={{ opacity: 0.8, letterSpacing: "0.1em" }}>
                PRICE
              </Text>
              <div className="c--buyBox_big">
                {formatUsdc(p.priceAtomic)}
                <small
                  style={{
                    display: "block",
                    marginBlockStart: "var(--s5)",
                    fontSize: "var(--fz--m)",
                  }}
                >
                  テスト USDC
                </small>
              </div>
              <Text fz="xs" style={{ opacity: 0.85 }}>
                Hedera Testnet · x402 で著者へ直接
              </Text>
            </Stack>
          </div>
          <Stack g="20" p="30">
            <Text fw="bold">買うのは、あなたの AI です</Text>
            <ol className="c--steps">
              <li>AI が、検証条件と手元のコードを照合します</li>
              <li>買う・聞き返す・見送るを決めます</li>
              <li>買うときだけ、署名の前に払い先を 3 項目で確かめます</li>
              <li>引用できる一行が、版・取引とともに返ります</li>
            </ol>
          </Stack>
        </aside>
      </Box>
    </WithSide>
  );
}
