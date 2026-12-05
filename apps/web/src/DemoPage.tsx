import { Heading, Stack, Text, Wrapper } from "lism-css/react";
import { ArticleList } from "./articles/ArticleList.tsx";
import { PublicTransactions } from "./receipt/PublicTransactions.tsx";
import { ResolvePage } from "./resolve/ResolvePage.tsx";

// The live demo page (US5): no login. Resolve a seller's name, ask its agent, see past purchases.

export function DemoPage() {
  return (
    <Wrapper contentSize="s" p="30">
      <Stack g="30">
        <Stack g="5">
          <Heading level="1" fz="2xl">
            FetchDog
          </Heading>
          <Text c="text-2">
            その一行を確かめた人に、AI が払う。買い手の AI
            が支払う前に確かめることを、ここで自分で確かめられます。
          </Text>
        </Stack>
        <ArticleList />
        <ResolvePage />
        <PublicTransactions />
      </Stack>
    </Wrapper>
  );
}
