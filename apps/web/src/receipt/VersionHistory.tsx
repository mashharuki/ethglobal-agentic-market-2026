import { Heading, Stack, Text } from "lism-css/react";
import { useEffect, useState } from "react";
import { config } from "../config.ts";
import { formatUsdc } from "./receipt.ts";

// The versions of one article, newest first, each with its price, the hash of its body and the HCS
// record that fixes it. A version a buyer already paid for stays theirs when a newer version is
// published: they can get it again without paying (redeem_article, with the transaction id on their
// receipt). The page never holds a buyer's key, so redeeming happens in the buyer's own tool.

interface VersionPreview {
  version: number;
  priceAtomic: string;
  bodySha256: string;
  hcs: { topicId: string; sequence: number };
}

const HASHSCAN = "https://hashscan.io/testnet/topic";

export function VersionHistory({ articleId, current }: { articleId: string; current: number }) {
  const [versions, setVersions] = useState<VersionPreview[] | null>(null);

  useEffect(() => {
    fetch(`${config.apiBaseUrl}/api/articles/${encodeURIComponent(articleId)}/versions`)
      .then((r) => (r.ok ? (r.json() as Promise<VersionPreview[]>) : []))
      .then(setVersions)
      .catch(() => setVersions([]));
  }, [articleId]);

  if (versions === null || versions.length < 2) return null;
  return (
    <Stack as="section" aria-labelledby="versions-title" g="10">
      <Heading id="versions-title" level="2" fz="m">
        版の履歴
      </Heading>
      <Text c="text-2" fz="s">
        すでに買った版は、新しい版が出ても、その版のまま読み直せます（支払いは要りません）。読み直すときは、買い手のツール
        <code>redeem_article</code> に、購入記録の取引 ID を渡してください。
      </Text>
      <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
        {versions.map((v) => (
          <li key={v.version} style={{ padding: "6px 0", borderBottom: "1px solid #e5e4e7" }}>
            <a href={`?article=${encodeURIComponent(articleId)}&version=${v.version}`}>
              <strong>版 {v.version}</strong>
            </a>
            {v.version === current ? "（表示中）" : ""}　{formatUsdc(v.priceAtomic)} テスト USDC　
            <a href={`${HASHSCAN}/${v.hcs.topicId}`} target="_blank" rel="noreferrer noopener">
              記録 #{v.hcs.sequence}
            </a>
            <div style={{ fontSize: "0.8em", opacity: 0.7, wordBreak: "break-all" }}>
              {v.bodySha256}
            </div>
          </li>
        ))}
      </ul>
    </Stack>
  );
}
