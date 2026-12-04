import { useState } from "react";
import { Box, Cluster, Group, Heading, Link, Stack, Text, WithSide, Wrapper } from "lism-css/react";
import { ArrowRight, Search } from "lucide-react";
import { blogArticles, blogHref } from "../article-data.jsx";
import fetchdog from "./assets/fetchdog.png";
import "./blog.css";

export function BlogFrame({ children }) {
  return (
    <Group isContainer lang="ja" min-h="100vh" bgc="blogPaper" c="text" className="c--blog">
      <Group as="header" px={["20", "35"]} py="15" bd-be bdc="blogLine">
        <Wrapper contentSize="l">
          <Cluster g="10" jc="between">
            <Link href={blogHref("blog")} c="text" td="none" aria-label="FetchDog の記事一覧">
              <Cluster as="span" g="10">
                <Box as="img" src={fetchdog} alt="" w="var(--s35)" h="var(--s35)" bdrs="10" />
                <Text as="span" fw="bold" fz="l">
                  FetchDog
                </Text>
              </Cluster>
            </Link>
            <Cluster as="nav" aria-label="サイト" g={["15", "30"]} fz="s">
              <Link href={blogHref("blog")} c="text" td="none" fw="bold" py="10">
                記事一覧
              </Link>
              <Link href={blogHref("landing")} c="text-2" td="none" py="10">
                照合デモ <ArrowRight size="1em" aria-hidden="true" />
              </Link>
            </Cluster>
          </Cluster>
        </Wrapper>
      </Group>

      <Group as="main" px={["20", "35"]} py={["30", null, "45"]}>
        <Wrapper contentSize="l">{children}</Wrapper>
      </Group>
    </Group>
  );
}

export function ArticleMeta({ article }) {
  return (
    <Cluster g="10" fz="s" c="text-2">
      <Text as="span">
        著者 {article.author}{" "}
        <Text as="span" fz="xs">
          (見本)
        </Text>
      </Text>
      <Text as="span">{article.version}</Text>
    </Cluster>
  );
}

export function BlogArticle({ article }) {
  return (
    <Stack as="article" g="15" py={["25", "35"]} bd-bs bdc="blogLine">
      <Heading level="2" fz={["xl", null, "2xl"]} lh="1.4">
        <Link href={blogHref("article", article)} c="text" td="none" hov="underline">
          {article.title} <ArrowRight size="0.8em" strokeWidth={1.5} aria-hidden="true" />
        </Link>
      </Heading>
      <Text c="text-2" lh="1.75">
        {article.summary}
      </Text>
      <Cluster jc="between" g="10">
        <ArticleMeta article={article} />
        <Text as="span" fz="s" fw="bold">
          {article.price} テスト USDC
        </Text>
      </Cluster>
    </Stack>
  );
}

export default function BlogPage() {
  const [query, setQuery] = useState("");
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = blogArticles.filter((article) => {
    const searchable = [
      article.title,
      article.error,
      article.method,
      article.author,
      article.network,
      article.sdk,
      article.summary,
      article.operation,
      article.condition,
      article.environment,
    ]
      .join(" ")
      .toLowerCase();
    return terms.every((term) => searchable.includes(term));
  });
  return (
    <BlogFrame>
      <Stack g={["20", null, "30"]}>
        <WithSide sideW="var(--sz--xs)" g={["20", "30"]} ai="end">
          <Stack g="10">
            <Heading level="1" fz={["2xl", "3xl", "4xl"]} ff="accent" lh="1.35">
              検証記事
            </Heading>
            <Text c="text-2" lh="1.75">
              開発中に起きた困りごとと、原因を確かめた記録。
            </Text>
          </Stack>
          <Stack isSide g="5" role="search" aria-label="検証記事">
            <Text as="label" htmlFor="blog-search" fz="s" fw="bold">
              記事を検索
            </Text>
            <Cluster
              g="10"
              bgc="base"
              bdrs="10"
              bd
              bdc="controlLine"
              px="15"
              className="c--blogSearch"
            >
              <Search size="var(--s20)" strokeWidth={1.5} aria-hidden="true" />
              <Box
                as="input"
                id="blog-search"
                type="search"
                className="set--plain"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="困りごと、エラー名、著者"
                autoComplete="off"
                fz="m"
                py="15"
                fxg="1"
                min-w="0"
              />
            </Cluster>
          </Stack>
        </WithSide>

        <Group role="status" className="u--srOnly">
          {matches.length} 件の記事
        </Group>
        <Stack as="section" aria-label="記事" bd-be bdc="blogLine">
          {matches.length ? (
            matches.map((article) => <BlogArticle key={article.id} article={article} />)
          ) : (
            <Text py="30" bd-bs bdc="blogLine">
              一致する記事がありません。別の言葉で検索してください。
            </Text>
          )}
        </Stack>
      </Stack>
    </BlogFrame>
  );
}
