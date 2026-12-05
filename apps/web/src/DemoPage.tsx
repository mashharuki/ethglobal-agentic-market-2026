import { Box, Cluster, Flex, Lism, Stack, Text, WithSide } from "lism-css/react";
import { ArticleList } from "./articles/ArticleList.tsx";
import { PublicTransactions } from "./receipt/PublicTransactions.tsx";
import { ResolvePage } from "./resolve/ResolvePage.tsx";
import { SiteShell } from "./ui/Shell.tsx";

// The live demo page (US5): no login. A short pitch, the articles for sale, a place to resolve a
// seller's name and ask its agent, and the purchases so far.

function Hero() {
  return (
    <Lism className="c--hero" p="40">
      <WithSide sideW="22rem" mainW="55%" g="40" ai="center">
        <Stack g="25">
          <Cluster g="10">
            <span className="b--chip b--chip--gold">ETHGlobal Agentic Markets 2026</span>
            <span className="b--chip">テストネットで動作</span>
          </Cluster>
          <h1>
            その一行を確かめた人に、
            <br />
            <em>AI が払う。</em>
          </h1>
          <Text fz="l" lh="l" style={{ opacity: 0.92 }}>
            エラーで手が止まったとき、買い手の AI
            は記事の著者が書いた「検証条件」と手元のコードを照合し、
            買う・聞き返す・見送るを決めます。買うときは、実験をした著者へ直接、0.01 テスト USDC。
          </Text>
          <Cluster g="15">
            <a className="b--btn b--btn--gold" href="#articles">
              記事を見る →
            </a>
            <a className="b--btn b--btn--ghost" href="#resolve">
              自分で確かめる
            </a>
            <a className="b--btn b--btn--ghost" href="?author">
              ✎ 記事を投稿する
            </a>
          </Cluster>
          <Flex g="15" fxw="wrap">
            <div className="c--stat">
              <b>3</b>
              <span>
                署名の前に
                <br />
                確かめる項目
              </span>
            </div>
            <div className="c--stat">
              <b>0.01</b>
              <span>
                1 記事の価格
                <br />
                （テスト USDC）
              </span>
            </div>
            <div className="c--stat">
              <b>HCS</b>
              <span>
                買った版の
                <br />
                ハッシュを記録
              </span>
            </div>
          </Flex>
        </Stack>
        <Box isSide className="c--hero_art" aria-hidden="true">
          <span className="c--hero_float c--hero_float--a">✓ 実機で確かめた</span>
          <img className="c--hero_logo" src="/fetchdog-logo.png" alt="" width="240" height="240" />
          <span className="c--hero_float c--hero_float--b">ENS の名前で見つかる</span>
          <span className="c--hero_float c--hero_float--c">＋0.01 → 著者へ</span>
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
