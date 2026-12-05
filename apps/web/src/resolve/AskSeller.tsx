import { Cluster, Stack, Text } from "lism-css/react";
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
    <section className="c--field b--card" aria-labelledby="ask-title">
      <Stack g="20" p="40">
        <div className="c--sectionHead">
          <h2 id="ask-title">販売エージェントに質問する</h2>
          <span className="b--chip b--chip--ens">MCP · ブラウザから直接</span>
        </div>
        <Text c="text-2" fz="s">
          上で見つけた窓口（<code>{endpoint}</code>
          ）へ、ブラウザから直接つなぎます。答えは、公開された検証条件だけが根拠です。
        </Text>
        {articles.length === 0 ? (
          <div className="c--empty">
            質問できる記事を読み込めませんでした（接続先：{config.apiBaseUrl}）。
          </div>
        ) : (
          <>
            <div>
              <label htmlFor="ask-article">記事</label>
              <select
                id="ask-article"
                value={selected}
                onChange={(e) => setSelected(Number(e.target.value))}
              >
                {articles.map((a, i) => (
                  <option key={`${a.id}-${a.version}`} value={i}>
                    {a.title}（版 {a.version}）
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="ask-question">質問</label>
              <textarea
                id="ask-question"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                rows={2}
                maxLength={500}
              />
            </div>
            <Cluster g="10">
              {EXAMPLES.map((example) => (
                <button
                  key={example}
                  type="button"
                  className="c--tagBtn b--chip"
                  onClick={() => setQuestion(example)}
                >
                  {example}
                </button>
              ))}
            </Cluster>
            <div>
              <button
                type="button"
                className="b--btn b--btn--primary"
                onClick={ask}
                disabled={state.kind === "asking" || question.trim() === ""}
              >
                {state.kind === "asking" ? <span className="c--spin" /> : null}
                {state.kind === "asking" ? "質問中" : "質問する"}
              </button>
            </div>
          </>
        )}
        <div aria-live="polite">
          {state.kind === "answer" && (
            <div className="c--notice">
              <Stack g="10">
                <Cluster g="10">
                  <span className="b--chip b--chip--gold">{STATUS_LABEL[state.answer.status]}</span>
                </Cluster>
                <Text>{state.answer.answer}</Text>
                <Text c="text-2" fz="xs">
                  根拠の項目：
                  {state.answer.sourceFields.length === 0
                    ? "なし"
                    : state.answer.sourceFields.join("、")}
                </Text>
              </Stack>
            </div>
          )}
          {state.kind === "error" && (
            <div className="c--notice">質問できませんでした：{state.message}</div>
          )}
        </div>
      </Stack>
    </section>
  );
}
