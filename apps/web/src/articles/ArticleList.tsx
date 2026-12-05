import type { ArticlePreview as Preview } from "@fetchdog/shared";
import { AutoColumns, Cluster, Flex, Stack, Text } from "lism-css/react";
import { useEffect, useMemo, useState } from "react";
import { config } from "../config.ts";
import { useI18n } from "../i18n/I18n.tsx";
import { formatUsdc } from "../receipt/receipt.ts";
import { Avatar, hueOf, thumbWord, vars } from "../ui/parts.tsx";

// The public list of articles for sale, as cards: what it was verified against, who wrote it and the
// price. A search box and one chip per SDK narrow the list. Each card links to the detail page. No
// body is ever sent here (FR-003).

function topics(p: Preview) {
  return "conditions" in p ? [p.conditions.sdk] : p.publicPreview.topics;
}
function excerpt(p: Preview) {
  return "conditions" in p ? p.conditions.operation : p.publicPreview.excerpt;
}
export function ArticleList() {
  const { t } = useI18n();
  const [state, setState] = useState<
    { kind: "loading" } | { kind: "done"; list: Preview[] } | { kind: "error" }
  >({ kind: "loading" });
  const [query, setQuery] = useState("");
  const [sdk, setSdk] = useState<string | null>(null);

  useEffect(() => {
    fetch(`${config.apiBaseUrl}/api/articles?format=all`)
      .then((r) =>
        r.ok ? (r.json() as Promise<Preview[]>) : Promise.reject(new Error(String(r.status))),
      )
      .then((list) => setState({ kind: "done", list }))
      .catch(() => setState({ kind: "error" }));
  }, []);

  const list = state.kind === "done" ? state.list : [];
  const sdks = useMemo(() => [...new Set(list.flatMap(topics))], [list]);
  const shown = list.filter((a) => {
    const text = `${a.title} ${a.sellerEnsName} ${topics(a).join(" ")} ${excerpt(a)}`.toLowerCase();
    return (sdk === null || topics(a).includes(sdk)) && text.includes(query.trim().toLowerCase());
  });

  return (
    <Stack g="30">
      <div className="c--sectionHead">
        <h2 id="articles-title">{t("list.title")}</h2>
        <label className="c--search">
          <span style={{ position: "absolute", clip: "rect(0 0 0 0)" }}>
            {t("list.searchLabel")}
          </span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("list.searchPlaceholder")}
          />
        </label>
      </div>

      {sdks.length > 1 && (
        <Cluster g="10">
          <button
            type="button"
            className="c--tagBtn b--chip"
            aria-pressed={sdk === null}
            onClick={() => setSdk(null)}
          >
            {t("list.all")}
          </button>
          {sdks.map((name) => (
            <button
              key={name}
              type="button"
              className="c--tagBtn b--chip b--chip--mono"
              aria-pressed={sdk === name}
              onClick={() => setSdk(sdk === name ? null : name)}
            >
              {name}
            </button>
          ))}
        </Cluster>
      )}

      {state.kind === "loading" && (
        <AutoColumns cols="20rem" g="30">
          <div className="c--skeleton" />
          <div className="c--skeleton" />
        </AutoColumns>
      )}
      {state.kind === "error" && (
        <div className="c--empty">{t("list.error", { url: config.apiBaseUrl })}</div>
      )}
      {state.kind === "done" && shown.length === 0 && (
        <div className="c--empty">{list.length === 0 ? t("list.empty") : t("list.noMatch")}</div>
      )}
      {state.kind === "done" && shown.length > 0 && (
        <AutoColumns cols="20rem" g="30">
          {shown.map((a, i) => (
            <article
              key={`${a.id}-${a.version}`}
              className="c--articleCard b--card"
              style={vars({ "--i": i })}
            >
              <div className="c--thumb" style={vars({ "--hue": hueOf(a.id) })}>
                <span className="c--thumb_badge b--chip b--chip--ok">
                  {t("conditions" in a ? "card.verified" : "detail.preview")}
                </span>
                <span className="c--thumb_word">{thumbWord(topics(a)[0] ?? "")}</span>
                <span className="c--thumb_ver b--chip b--chip--mono">
                  {t("common.version", { v: a.version })}
                </span>
              </div>
              <Stack g="15" p="25" style={{ flex: 1 }}>
                <h3 className="c--articleCard_title">
                  <a href={`?article=${encodeURIComponent(a.id)}&version=${a.version}`}>
                    {a.title}
                  </a>
                </h3>
                <Text fz="s" c="text-2" className="c--articleCard_desc">
                  {excerpt(a)}
                </Text>
                <Cluster g="10">
                  <span className="b--chip b--chip--mono">
                    {topics(a).join(" · ")} {"conditions" in a ? a.conditions.sdkVersion : ""}
                  </span>
                </Cluster>
                <Flex g="15" ai="center" jc="between" style={{ marginBlockStart: "auto" }}>
                  <Flex g="10" ai="center" style={{ minInlineSize: 0 }}>
                    <Avatar name={a.sellerEnsName} />
                    <Text fz="xs" fw="bold" c="text-2" style={{ overflowWrap: "anywhere" }}>
                      {a.sellerEnsName}
                    </Text>
                  </Flex>
                  <span className="c--price">{formatUsdc(a.priceAtomic)} USDC</span>
                </Flex>
              </Stack>
            </article>
          ))}
        </AutoColumns>
      )}
    </Stack>
  );
}
