import {
  Box,
  Cluster,
  Group,
  Heading,
  Link,
  ListItem,
  Stack,
  Text,
  WithSide,
} from "lism-css/react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { blogArticles, blogHref } from "../article-data.jsx";
import { ArticleMeta, BlogFrame } from "./blog.jsx";

function ArticlePreview({ article }) {
  const fields = [
    ["対象 SDK", article.sdk, article.contracts],
    ["環境", article.network, article.environment],
    [
      "対象の操作",
      `${article.controller ? `${article.controller}.` : ""}${article.method}(txId)`,
      article.operation,
    ],
    ["エラー名", article.error],
    ["失敗の条件", article.condition],
    ["証拠の種類", article.evidence],
  ];
  return (
    <Stack as="section" aria-labelledby="article-conditions" g="15">
      <Heading level="2" id="article-conditions" fz="xl">
        検証条件
      </Heading>
      <Stack as="dl" g="0">
        {fields.map(([label, value, note]) => (
          <WithSide key={label} sideW="var(--s60)" g={["5", "20"]} bd-bs bdc="blogLine" py="15">
            <ListItem as="dt" isSide fz="s" fw="bold">
              {label}
            </ListItem>
            <Stack as="dd" g="5" ovw="anywhere">
              <Text lh="1.75">{value}</Text>
              {note && (
                <Text c="text-2" fz="s" lh="1.75">
                  {note}
                </Text>
              )}
            </Stack>
          </WithSide>
        ))}
      </Stack>
      <Group as="section" bgc="blogShade" p="20" bdrs="20">
        <Stack g="10">
          <Heading level="3" fz="m">
            対象外
          </Heading>
          <Stack as="ul" g="5" ps="20" fz="s" className="c--blogScope">
            {article.exclusions.map((item) => (
              <Box as="li" key={item}>
                {item}
              </Box>
            ))}
          </Stack>
        </Stack>
      </Group>
    </Stack>
  );
}

export default function ArticlePage() {
  const articleId = new URLSearchParams(window.location.search).get("article");
  const article = articleId
    ? blogArticles.find((entry) => entry.id === articleId)
    : blogArticles[0];

  return (
    <BlogFrame>
      <Stack g={["25", null, "35"]}>
        <Link href={blogHref("blog")} c="brand" td="none" hov="underline" fz="s" aslf="start">
          <Cluster as="span" g="10">
            <ArrowLeft size="1em" aria-hidden="true" /> 記事一覧に戻る
          </Cluster>
        </Link>
        {article ? (
          <Stack as="article" g={["25", null, "35"]}>
            <Stack g="15" pb="25" bd-be bdc="blogLine">
              <Text fz="s" c="brand">
                無料プレビュー
              </Text>
              <Heading level="1" ff="accent" fz={["2xl", "3xl", "4xl"]} lh="1.35" ovw="anywhere">
                {article.title}
              </Heading>
              <Text c="text-2" lh="1.75">
                {article.summary}
              </Text>
              <ArticleMeta article={article} />
            </Stack>
            <WithSide sideW="var(--sz--xs)" g={["25", null, "40"]} ai="start">
              <Stack as="section" aria-labelledby="article-takeaway" g="15">
                <Heading level="2" id="article-takeaway" fz="xl">
                  この記事で分かること
                </Heading>
                <Text lh="1.75">{article.takeaway}</Text>
              </Stack>
              <Stack as="aside" isSide g="10" p="20" bgc="base" bdrs="20" bd bdc="blogLine">
                <Heading level="2" fz="l">
                  有料本文
                </Heading>
                <Text fz="s" c="text-2" lh="1.75">
                  {article.paidSummary}
                </Text>
                <Text fw="bold">{article.price} テスト USDC</Text>
                <Link
                  href={blogHref("landing")}
                  c="brand"
                  td="none"
                  hov="underline"
                  fw="bold"
                  fz="s"
                >
                  <Cluster as="span" g="10" py="10">
                    照合デモを見る <ArrowRight size="1em" aria-hidden="true" />
                  </Cluster>
                </Link>
              </Stack>
            </WithSide>
            <Group as="details" bd-bs bdc="blogLine">
              <Text
                as="summary"
                fz="s"
                c="brand"
                fw="bold"
                py="15"
                className="c--articleDetailsToggle"
              >
                技術的な詳細
              </Text>
              <ArticlePreview article={article} />
            </Group>
          </Stack>
        ) : (
          <Heading level="1" fz="2xl">
            記事が見つかりません
          </Heading>
        )}
      </Stack>
    </BlogFrame>
  );
}
