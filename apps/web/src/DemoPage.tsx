import { Box, Cluster, Flex, Lism, Stack, Text, WithSide } from "lism-css/react";
import { ArticleList } from "./articles/ArticleList.tsx";
import { useI18n } from "./i18n/I18n.tsx";
import { PublicTransactions } from "./receipt/PublicTransactions.tsx";
import { ResolvePage } from "./resolve/ResolvePage.tsx";
import { SiteShell } from "./ui/Shell.tsx";

// The live demo page (US5): no login. A short pitch, the articles for sale, a place to resolve a
// seller's name and ask its agent, and the purchases so far.

function Hero() {
  const { t } = useI18n();
  return (
    <Lism className="c--hero" p="40">
      <WithSide sideW="22rem" mainW="55%" g="40" ai="center">
        <Stack g="25">
          <Cluster g="10">
            <span className="b--chip b--chip--gold">ETHGlobal Agentic Markets 2026</span>
            <span className="b--chip">{t("hero.badge")}</span>
          </Cluster>
          <h1>
            {t("hero.h1a")}
            <br />
            <em>{t("hero.h1b")}</em>
          </h1>
          <Text fz="m" lh="l" style={{ opacity: 0.92 }}>
            {t("hero.lead")}
          </Text>
          <Cluster g="15">
            <a className="b--btn b--btn--gold" href="#articles">
              {t("hero.cta.articles")}
            </a>
            <a className="b--btn b--btn--ghost" href="#resolve">
              {t("hero.cta.resolve")}
            </a>
            <a className="b--btn b--btn--ghost" href="?author=new">
              {t("hero.cta.post")}
            </a>
          </Cluster>
          <Flex g="15" fxw="wrap">
            <div className="c--stat">
              <b>3</b>
              <span>
                {t("hero.stat1a")}
                <br />
                {t("hero.stat1b")}
              </span>
            </div>
            <div className="c--stat">
              <b>0.01</b>
              <span>
                {t("hero.stat2a")}
                <br />
                {t("hero.stat2b")}
              </span>
            </div>
            <div className="c--stat">
              <b>HCS</b>
              <span>
                {t("hero.stat3a")}
                <br />
                {t("hero.stat3b")}
              </span>
            </div>
          </Flex>
        </Stack>
        <Box isSide className="c--hero_art" aria-hidden="true">
          <span className="c--hero_float c--hero_float--a">{t("hero.float1")}</span>
          <img className="c--hero_logo" src="/fetchdog-logo.png" alt="" width="240" height="240" />
          <span className="c--hero_float c--hero_float--b">{t("hero.float2")}</span>
          <span className="c--hero_float c--hero_float--c">{t("hero.float3")}</span>
        </Box>
      </WithSide>
    </Lism>
  );
}

export function DemoPage() {
  return (
    <SiteShell active="home">
      <Stack g="60">
        <Hero />
        <section id="articles" aria-labelledby="articles-title">
          <ArticleList />
        </section>
        <section id="resolve" aria-labelledby="resolve-title">
          <ResolvePage />
        </section>
        <section id="transactions" aria-labelledby="tx-title">
          <PublicTransactions />
        </section>
      </Stack>
    </SiteShell>
  );
}
