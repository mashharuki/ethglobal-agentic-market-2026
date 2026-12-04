import { Columns, Group, Heading, Stack, Wrapper } from "lism-css/react";
import { blogArticles } from "../article-data.jsx";
import { BlogArticle } from "./blog.jsx";
import { ArticleRow, articles, CaseButton } from "./landing.jsx";

export default function ComponentsPage() {
  return (
    <Group lang="ja" isContainer bgc="canvas" c="text" p="30" className="c--fetchdog">
      <Wrapper contentSize="s">
        <Stack g="25">
          <Heading level="1" fz="2xl">
            FetchDog の部品
          </Heading>
          <Stack g="10">
            <Heading level="2" fz="m">
              エラーの切り替え
            </Heading>
            <Columns cols={2} g="10">
              <CaseButton selected>実行時エラー</CaseButton>
              <CaseButton selected={false}>ビルドエラー</CaseButton>
            </Columns>
          </Stack>
          <Stack g="10">
            <Heading level="2" fz="m">
              検証記事
            </Heading>
            <ArticleRow article={articles[0]} match="一致" />
          </Stack>
          <Stack g="10">
            <Heading level="2" fz="m">
              ブログの記事
            </Heading>
            <BlogArticle article={blogArticles[0]} />
          </Stack>
        </Stack>
      </Wrapper>
    </Group>
  );
}
