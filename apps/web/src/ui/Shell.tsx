import { Cluster, Flex, Stack, Text, Wrapper } from "lism-css/react";
import type { ReactNode } from "react";

// The frame every screen shares: a sticky header (logo, sections, a link to the author page) and a
// footer. The look is a tech blog in the spirit of Zenn and Qiita.

type Page = "home" | "author" | "other";

const NAV: { href: string; label: string }[] = [
  { href: "./#articles", label: "記事" },
  { href: "./#resolve", label: "名前を確かめる" },
  { href: "./#transactions", label: "取引" },
];

export function SiteShell({ active = "other", children }: { active?: Page; children: ReactNode }) {
  return (
    <>
      <header className="c--siteHeader">
        <Wrapper contentSize="l" px="20">
          <Flex ai="center" jc="between" g="20" py="15">
            <a className="c--siteHeader_brand" href="./" aria-label="FetchDog のトップへ">
              <img src="/fetchdog-logo.png" alt="" width="40" height="40" />
              <b>FetchDog</b>
            </a>
            <nav className="c--siteHeader_nav" aria-label="ページ内の移動">
              {NAV.map((item) => (
                <a key={item.href} href={item.href}>
                  {item.label}
                </a>
              ))}
            </nav>
            <a
              className="b--btn b--btn--primary b--btn--sm"
              href="?author"
              aria-current={active === "author" ? "page" : undefined}
            >
              ✎ 投稿する
            </a>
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
              <Text fz="s">その一行を確かめた人に、AI が払う。</Text>
            </Stack>
            <Stack g="10" fz="s">
              <Cluster g="15">
                <span className="b--chip b--chip--ens">ENSv2 · Sepolia</span>
                <span className="b--chip b--chip--gold">x402 · Hedera Testnet</span>
                <span className="b--chip">MCP</span>
              </Cluster>
              <Cluster g="15" fz="s">
                <a href="./#articles">記事</a>
                <a href="./#resolve">名前を確かめる</a>
                <a href="?author">著者のページ（投稿・改訂）</a>
              </Cluster>
              <Text fz="xs">
                すべてテストネットで動いています。お金は動きません（テスト USDC）。 取引は{" "}
                <a href="https://hashscan.io/testnet" target="_blank" rel="noreferrer noopener">
                  HashScan
                </a>{" "}
                で、誰でも確かめられます。
              </Text>
            </Stack>
          </Flex>
        </Wrapper>
      </footer>
    </>
  );
}
