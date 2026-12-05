import { Heading, Stack, Text } from "lism-css/react";
import { useEffect, useState } from "react";
import { config } from "../config.ts";
import { formatUsdc } from "../receipt/receipt.ts";

// The public list of articles for sale: the title, who wrote it, what it was verified against and
// the price. Each links to the detail page. No body is ever sent here (FR-003).

interface Preview {
  id: string;
  version: number;
  title: string;
  sellerEnsName: string;
  conditions: { sdk: string; sdkVersion: string; operation: string };
  priceAtomic: string;
}

export function ArticleList() {
  const [state, setState] = useState<
    { kind: "loading" } | { kind: "done"; list: Preview[] } | { kind: "error" }
  >({ kind: "loading" });

  useEffect(() => {
    fetch(`${config.apiBaseUrl}/api/articles`)
      .then((r) =>
        r.ok ? (r.json() as Promise<Preview[]>) : Promise.reject(new Error(String(r.status))),
      )
      .then((list) => setState({ kind: "done", list }))
      .catch(() => setState({ kind: "error" }));
  }, []);

  return (
    <Stack as="section" aria-labelledby="articles-title" g="15">
      <Heading id="articles-title" level="2" fz="m">
        販売中の記事
      </Heading>
      {state.kind === "loading" && <Text>読み込み中…</Text>}
      {state.kind === "error" && (
        <Text>記事の一覧を読み込めませんでした（接続先：{config.apiBaseUrl}）。</Text>
      )}
      {state.kind === "done" && state.list.length === 0 && (
        <Text>販売中の記事はまだありません。</Text>
      )}
      {state.kind === "done" && (
        <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
          {state.list.map((a) => (
            <li
              key={`${a.id}-${a.version}`}
              style={{ padding: "10px 0", borderBottom: "1px solid #e5e4e7" }}
            >
              <a href={`?article=${encodeURIComponent(a.id)}&version=${a.version}`}>
                <strong>{a.title}</strong>
              </a>
              <div style={{ fontSize: "0.85em", opacity: 0.75 }}>
                {a.sellerEnsName} · 版 {a.version} · {a.conditions.sdk} {a.conditions.sdkVersion} ·{" "}
                {formatUsdc(a.priceAtomic)} テスト USDC
              </div>
            </li>
          ))}
        </ul>
      )}
    </Stack>
  );
}
