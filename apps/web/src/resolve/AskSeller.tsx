import { Heading, Stack, Text } from "lism-css/react";
import { useEffect, useState } from "react";
import { config } from "../config.ts";
import { askScope, type ScopeAnswer } from "./mcp.ts";

// Ask the seller agent about an article version, straight from the browser to the seller MCP found
// through the ENS name. It answers only from the public verification conditions and says
// "未検証" for the rest (FR-021). The paid body is not reachable from here.

interface ArticleOption {
  id: string;
  version: number;
  title: string;
}

const EXAMPLES = [
  "cancelTimeLockExecution の失敗は、この記事で確かめられますか？",
  "ビルドエラーでも、この記事で分かりますか？",
  "この記事の対象外は何ですか？",
  "approveTimeLockExecution は直せますか？",
];

const STATUS_LABEL: Record<ScopeAnswer["status"], string> = {
  verified: "検証済みの範囲",
  excluded: "対象外",
  unverified: "未検証",
};

export function AskSeller({ endpoint }: { endpoint: string }) {
  const [articles, setArticles] = useState<ArticleOption[]>([]);
  const [selected, setSelected] = useState(0);
  const [question, setQuestion] = useState(EXAMPLES[0] ?? "");
  const [state, setState] = useState<
    | { kind: "idle" }
    | { kind: "asking" }
    | { kind: "answer"; answer: ScopeAnswer }
    | { kind: "error"; message: string }
  >({ kind: "idle" });

  useEffect(() => {
    fetch(`${config.apiBaseUrl}/api/articles`)
      .then((r) => (r.ok ? (r.json() as Promise<ArticleOption[]>) : []))
      .then((list) => setArticles(list.map(({ id, version, title }) => ({ id, version, title }))))
      .catch(() => setArticles([]));
  }, []);

  const article = articles[selected];
  const ask = async () => {
    if (article === undefined) return;
    setState({ kind: "asking" });
    try {
      const answer = await askScope(endpoint, {
        articleId: article.id,
        version: article.version,
        question,
      });
      setState({ kind: "answer", answer });
    } catch (error) {
      setState({ kind: "error", message: error instanceof Error ? error.message : String(error) });
    }
  };

  return (
    <Stack as="section" aria-labelledby="ask-title" g="15">
      <Heading id="ask-title" level="2" fz="m">
        販売エージェントに質問する
      </Heading>
      <Text c="text-2" fz="s">
        上で見つけた窓口（{endpoint}
        ）へ、ブラウザから直接つなぎます。答えは、公開された検証条件だけが根拠です。
      </Text>
      {articles.length === 0 ? (
        <Text>質問できる記事を読み込めませんでした（接続先：{config.apiBaseUrl}）。</Text>
      ) : (
        <>
          <label>
            記事　
            <select value={selected} onChange={(e) => setSelected(Number(e.target.value))}>
              {articles.map((a, i) => (
                <option key={`${a.id}-${a.version}`} value={i}>
                  {a.title}（版 {a.version}）
                </option>
              ))}
            </select>
          </label>
          <label>
            質問
            <textarea
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              rows={2}
              maxLength={500}
              style={{ width: "100%" }}
            />
          </label>
          <div>
            {EXAMPLES.map((example) => (
              <button
                key={example}
                type="button"
                onClick={() => setQuestion(example)}
                style={{ marginRight: 8, marginBottom: 8 }}
              >
                {example}
              </button>
            ))}
          </div>
          <div>
            <button
              type="button"
              onClick={ask}
              disabled={state.kind === "asking" || question.trim() === ""}
            >
              {state.kind === "asking" ? "質問中…" : "質問する"}
            </button>
          </div>
        </>
      )}
      <div aria-live="polite">
        {state.kind === "answer" && (
          <Stack g="5">
            <Text fw="bold">{STATUS_LABEL[state.answer.status]}</Text>
            <Text>{state.answer.answer}</Text>
            <Text c="text-2" fz="s">
              根拠の項目：
              {state.answer.sourceFields.length === 0
                ? "なし"
                : state.answer.sourceFields.join("、")}
            </Text>
          </Stack>
        )}
        {state.kind === "error" && <Text>質問できませんでした：{state.message}</Text>}
      </div>
    </Stack>
  );
}
