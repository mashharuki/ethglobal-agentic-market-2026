import { Cluster, Stack, Text } from "lism-css/react";
import { useEffect, useState } from "react";
import { config } from "../config.ts";
import { useI18n } from "../i18n/I18n.tsx";
import { askScope, type ScopeAnswer } from "./mcp.ts";

// Ask the seller agent about an article version, straight from the browser to the seller MCP found
// through the ENS name. It answers only from the public verification conditions and says
// "未検証" for the rest (FR-021). The paid body is not reachable from here.

interface ArticleOption {
  id: string;
  version: number;
  title: string;
}

const EXAMPLE_KEYS = ["ask.ex1", "ask.ex2", "ask.ex3", "ask.ex4"] as const;

const STATUS_KEY = {
  verified: "ask.status.verified",
  excluded: "ask.status.excluded",
  unverified: "ask.status.unverified",
} as const;

export function AskSeller({ endpoint }: { endpoint: string }) {
  const { t, rich } = useI18n();
  const [articles, setArticles] = useState<ArticleOption[]>([]);
  const [selected, setSelected] = useState(0);
  const [question, setQuestion] = useState(t(EXAMPLE_KEYS[0]));
  const [state, setState] = useState<
    | { kind: "idle" }
    | { kind: "asking" }
    | { kind: "answer"; answer: ScopeAnswer }
    | { kind: "error"; message: string }
  >({ kind: "idle" });

  useEffect(() => {
    fetch(`${config.apiBaseUrl}/api/articles?format=all`)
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
          <h2 id="ask-title">{t("ask.title")}</h2>
          <span className="b--chip b--chip--ens">{t("ask.chip")}</span>
        </div>
        <Text c="text-2" fz="s">
          {rich("ask.lead", { endpoint })}
        </Text>
        {articles.length === 0 ? (
          <div className="c--empty">{t("ask.noArticles", { url: config.apiBaseUrl })}</div>
        ) : (
          <>
            <div>
              <label htmlFor="ask-article">{t("ask.article")}</label>
              <select
                id="ask-article"
                value={selected}
                onChange={(e) => setSelected(Number(e.target.value))}
              >
                {articles.map((a, i) => (
                  <option key={`${a.id}-${a.version}`} value={i}>
                    {t("ask.option", { title: a.title, v: a.version })}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="ask-question">{t("ask.question")}</label>
              <textarea
                id="ask-question"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                rows={2}
                maxLength={500}
              />
            </div>
            <Cluster g="10">
              {EXAMPLE_KEYS.map((key) => t(key)).map((example) => (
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
                {state.kind === "asking" ? t("ask.asking") : t("ask.submit")}
              </button>
            </div>
          </>
        )}
        <div aria-live="polite">
          {state.kind === "answer" && (
            <div className="c--notice">
              <Stack g="10">
                <Cluster g="10">
                  <span className="b--chip b--chip--gold">
                    {t(STATUS_KEY[state.answer.status])}
                  </span>
                </Cluster>
                <Text>{state.answer.answer}</Text>
                <Text c="text-2" fz="xs">
                  {t("ask.basis", {
                    list:
                      state.answer.sourceFields.length === 0
                        ? t("ask.none")
                        : state.answer.sourceFields.join(t("list.sep")),
                  })}
                </Text>
              </Stack>
            </div>
          )}
          {state.kind === "error" && (
            <div className="c--notice">{t("ask.error", { message: state.message })}</div>
          )}
        </div>
      </Stack>
    </section>
  );
}
