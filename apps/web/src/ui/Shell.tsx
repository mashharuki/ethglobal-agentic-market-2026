import { Cluster, Flex, Stack, Text, Wrapper } from "lism-css/react";
import type { ReactNode } from "react";
import { LangSwitch, useI18n } from "../i18n/I18n.tsx";
import type { MessageKey } from "../i18n/ja.ts";

// The frame every screen shares: a sticky header (logo, sections, a link to the author page) and a
// footer. The look is a tech blog in the spirit of Zenn and Qiita.

type Page = "home" | "author" | "other";

const NAV: { href: string; label: MessageKey }[] = [
  { href: "./#articles", label: "nav.articles" },
  { href: "./#resolve", label: "nav.resolve" },
  { href: "./#transactions", label: "nav.transactions" },
];

export function SiteShell({ active = "other", children }: { active?: Page; children: ReactNode }) {
  const { t, rich } = useI18n();
  return (
    <>
      <header className="c--siteHeader">
        <Wrapper contentSize="l" px="20">
          <Flex ai="center" jc="between" g="20" py="15">
            <a className="c--siteHeader_brand" href="./" aria-label={t("brand.aria")}>
              <img src="/fetchdog-logo.png" alt="" width="40" height="40" />
              <b>FetchDog</b>
            </a>
            <nav className="c--siteHeader_nav" aria-label={t("nav.label")}>
              {NAV.map((item) => (
                <a key={item.href} href={item.href}>
                  {t(item.label)}
                </a>
              ))}
            </nav>
            <Flex ai="center" g="15">
              <LangSwitch />
              <a
                className="b--btn b--btn--primary b--btn--sm"
                href="?author"
                aria-current={active === "author" ? "page" : undefined}
              >
                {t("nav.post")}
              </a>
            </Flex>
          </Flex>
        </Wrapper>
      </header>

      <Wrapper contentSize="l" px="20" py="30">
        <main>{children}</main>
      </Wrapper>

      <footer className="c--siteFooter">
        <Wrapper contentSize="l" px="20" py="40">
          <Flex g="40" fxw="wrap" jc="between">
            <Stack g="10">
              <b>FetchDog</b>
              <Text fz="s">{t("footer.tagline")}</Text>
            </Stack>
            <Stack g="10" fz="s">
              <Cluster g="15">
                <span className="b--chip b--chip--ens">ENSv2 · Sepolia</span>
                <span className="b--chip b--chip--gold">x402 · Hedera Testnet</span>
                <span className="b--chip">MCP</span>
              </Cluster>
              <Cluster g="15" fz="s">
                <a href="./#articles">{t("nav.articles")}</a>
                <a href="./#resolve">{t("nav.resolve")}</a>
                <a href="?author">{t("footer.author")}</a>
              </Cluster>
              <Text fz="xs">
                {rich("footer.testnet", undefined, {
                  hs: (children) => (
                    <a href="https://hashscan.io/testnet" target="_blank" rel="noreferrer noopener">
                      {children}
                    </a>
                  ),
                })}
              </Text>
            </Stack>
          </Flex>
        </Wrapper>
      </footer>
    </>
  );
}
