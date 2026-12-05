import { Flex, Text, Wrapper } from "lism-css/react";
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
        <Wrapper className="c--wrap" contentSize="l">
          <div className="c--masthead">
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
                className="b--btn b--btn--sm"
                href="?author=new"
                aria-current={active === "author" ? "page" : undefined}
              >
                <svg
                  aria-hidden="true"
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="m4 20 4-1 12-12-3-3L5 16zM14 7l3 3" />
                </svg>
                {t("nav.post")}
              </a>
            </Flex>
          </div>
        </Wrapper>
      </header>

      <Wrapper className="c--wrap" contentSize="l" py="30">
        <main>{children}</main>
      </Wrapper>

      <footer className="c--siteFooter">
        <Wrapper className="c--wrap" contentSize="l" py="25">
          <Flex g="20" fxw="wrap" jc="between" ai="center">
            <b>FetchDog</b>
            <Text fz="xs">
              {rich("footer.testnet", undefined, {
                hs: (children) => (
                  <a href="https://hashscan.io/testnet" target="_blank" rel="noreferrer noopener">
                    {children}
                  </a>
                ),
              })}
            </Text>
          </Flex>
        </Wrapper>
      </footer>
    </>
  );
}
