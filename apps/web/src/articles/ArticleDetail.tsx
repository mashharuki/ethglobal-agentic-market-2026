import type { ArticlePreview as Preview } from "@fetchdog/shared";
import { Box, Cluster, Flex, Stack, Text, WithSide } from "lism-css/react";
import { useEffect, useState } from "react";
import { config } from "../config.ts";
import { useI18n } from "../i18n/I18n.tsx";
import { formatUsdc } from "../receipt/receipt.ts";
import { VersionHistory } from "../receipt/VersionHistory.tsx";
import { BuyDialog } from "../ui/BuyDialog.tsx";
import { Avatar, vars } from "../ui/parts.tsx";
import { SiteShell } from "../ui/Shell.tsx";

// One article version, as a buyer's AI sees it before paying: the verification conditions, the price,
// the version and the HCS record that fixes it. The paid body (arguments, before and after, logs,
// the quotable line) is not here; it comes with the purchase (FR-003).

const HASHSCAN = "https://hashscan.io/testnet";

export function ArticleDetail({ articleId, version }: { articleId: string; version: number }) {
  const { t } = useI18n();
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
        <nav className="c--crumb" aria-label={t("detail.crumbLabel")}>
          <a href="./">FetchDog</a>
          <span>/</span>
          <a href="./#articles">{t("detail.crumbArticles")}</a>
          {state.kind === "done" && (
            <>
              <span>/</span>
              <span>{t("common.version", { v: state.preview.version })}</span>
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
            {t("detail.missing")}
            <div style={{ marginBlockStart: "var(--s20)" }}>
              <a className="b--btn" href="./#articles">
                {t("detail.back")}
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
  const { t, rich } = useI18n();
  const [buying, setBuying] = useState(false);
  return (
    <WithSide sideW="21rem" mainW="55%" g="40" ai="start">
      <Stack g="35">
        <Stack g="20" className="c--articleHead">
          <Cluster g="10">
            <span className="b--chip b--chip--ok">
              {t("conditions" in p ? "card.verified" : "detail.preview")}
            </span>
            <span className="b--chip b--chip--mono">
              {"conditions" in p
                ? [p.conditions.sdk, p.conditions.sdkVersion].join(" ")
                : p.publicPreview.topics.join(" · ")}
            </span>
            <span className="b--chip b--chip--mono">{t("common.version", { v: p.version })}</span>
          </Cluster>
          <h1>{p.title}</h1>
          <Flex g="15" ai="center" fxw="wrap">
            <Avatar name={p.sellerEnsName} large />
            <Stack g="5">
              <Text fw="bold">{p.sellerEnsName}</Text>
              <Text fz="xs" c="text-2">
                {t("detail.authorNote")}
              </Text>
            </Stack>
          </Flex>
          {"conditions" in p && (
            <div className="c--notice c--notice--soft">{rich("detail.free")}</div>
          )}
        </Stack>

        {"publicPreview" in p ? (
          <Fact i={0} icon="¶" label={t("detail.preview")}>
            <Text style={{ whiteSpace: "pre-line" }}>{p.publicPreview.excerpt}</Text>
          </Fact>
        ) : (
          <div className="c--facts">
            <Fact i={0} icon="◆" label={t("detail.sdk")}>
              <Text fw="bold">
                {p.conditions.sdk}{" "}
                <span className="b--chip b--chip--mono">{p.conditions.sdkVersion}</span>
              </Text>
            </Fact>
            <Fact i={1} icon="☁" label={t("detail.environment")}>
              <Text>{p.conditions.environment}</Text>
            </Fact>
            <Fact i={2} icon="ƒ" label={t("detail.operation")}>
              <Text>{p.conditions.operation}</Text>
            </Fact>
            <Fact i={3} icon="✓" label={t("detail.evidence")}>
              <Cluster g="10">
                {p.conditions.evidenceKinds.map((kind) => (
                  <span key={kind} className="b--chip b--chip--ok">
                    {kind}
                  </span>
                ))}
              </Cluster>
            </Fact>
            <Fact i={4} icon="⊘" label={t("detail.exclusions")}>
              {p.conditions.exclusions.length === 0 ? (
                <Text c="text-2">{t("detail.none")}</Text>
              ) : (
                <Stack g="10">
                  {p.conditions.exclusions.map((item) => (
                    <span
                      key={item}
                      className="b--chip b--chip--ng"
                      style={{ whiteSpace: "normal" }}
                    >
                      {item}
                    </span>
                  ))}
                </Stack>
              )}
            </Fact>
          </div>
        )}

        <Stack g="15" className="c--fact b--card">
          <div className="c--fact_label">
            <i aria-hidden="true">#</i>
            {t("detail.hcs")}
          </div>
          <Text fz="s" c="text-2">
            {t("detail.hcsNote")}
          </Text>
          <code>{p.bodySha256}</code>
          <div>
            <a
              className="b--btn b--btn--sm"
              href={`${HASHSCAN}/topic/${p.hcs.topicId}`}
              target="_blank"
              rel="noreferrer noopener"
            >
              {t("detail.hcsLink", { n: p.hcs.sequence })}
            </a>
          </div>
        </Stack>
      </Stack>

      <Box isSide>
        <aside className="c--buyBox b--card" aria-label={t("buy.aria")}>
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
                  {t("buy.unit")}
                </small>
              </div>
              <Text fz="xs" style={{ opacity: 0.85 }}>
                {t("buy.via")}
              </Text>
            </Stack>
          </div>
          <Stack g="20" p="30">
            <Text fw="bold">{t("buy.head")}</Text>
            <ol className="c--steps">
              <li>{t("buy.s1")}</li>
              <li>{t("buy.s2")}</li>
              <li>{t("buy.s3")}</li>
              <li>{t("buy.s4")}</li>
            </ol>
            <button type="button" className="b--btn b--btn--gold" onClick={() => setBuying(true)}>
              {t("buy.button")}
            </button>
            <BuyDialog
              open={buying}
              onClose={() => setBuying(false)}
              articleId={p.id}
              version={p.version}
              title={p.title}
              sellerEnsName={p.sellerEnsName}
              priceAtomic={p.priceAtomic}
            />
          </Stack>
        </aside>
      </Box>
    </WithSide>
  );
}
