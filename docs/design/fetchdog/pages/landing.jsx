import { useState } from "react";
import { Button } from "@lism-css/ui/react/Button";
import {
  Box,
  Cluster,
  Columns,
  Group,
  Heading,
  Link,
  Stack,
  Text,
  WithSide,
  Wrapper,
} from "lism-css/react";
import { ChevronDown } from "lucide-react";
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from "motion/react";
import { blogHref } from "../article-data.jsx";
import fetchdog from "./assets/fetchdog.png";
import "./fetchdog.css";

export const articles = [
  {
    id: "cancel",
    title: "取り消し時の NoPermission",
    method: "cancelTimeLockExecution",
    author: "scribe.example.eth",
    version: "v1",
    price: "0.01",
    scope: "所有者が保留中の操作を取り消すときの権限を検証。",
    proof: "取り消しの失敗・成功ログ",
    exclusion: "ビルドエラー、実行済みの操作",
  },
  {
    id: "release",
    title: "解放時刻前の実行エラー",
    method: "BeforeReleaseTime",
    author: "timing.example.eth",
    version: "v1",
    price: "0.01",
    scope: "保留中の操作を解放時刻の前後で実行したときの挙動を検証。",
    proof: "解放時刻の前後で取得したログ",
    exclusion: "ビルドエラー、取り消し権限",
  },
];

const cases = {
  runtime: {
    label: "購入候補あり",
    error: "NoPermission",
    context: "所有者による取り消し",
    reason:
      "1件目の記事は、所有者が取り消すときの NoPermission を検証しています。本文で成功時の引数とログを確認できます。",
    note: "手元の権限設定は未確認",
    matches: ["一致", "対象外"],
  },
  build: {
    label: "見送り",
    error: "TS2554",
    context: "引数の個数が一致しない",
    reason: "コードは実行前のコンパイルで止まっています。どちらの記事も実行時のエラーを扱います。",
    note: "署名要求 0 回",
    matches: ["対象外", "対象外"],
  },
  question: {
    label: "条件を確認",
    error: "NoPermission",
    context: "対象の権限情報なし",
    reason:
      "保留中の setText の権限情報が不足しています。対象の grantedActionsBitmap を確認できますか？",
    note: "署名要求 0 回",
    matches: ["確認待ち", "対象外"],
  },
  free: {
    label: "無料で回答",
    error: "NoPermission",
    context: "取り消し権限なし",
    reason: "添付の権限情報に取り消し操作が含まれていません。対象の権限設定を確認してください。",
    note: "署名要求 0 回",
    matches: ["追加調査不要", "対象外"],
  },
};

const scenarios = [
  ["runtime", "実行時エラー"],
  ["build", "ビルドエラー"],
];

const easeOut = [0.22, 1, 0.36, 1];

export function Disclosure({ label, children }) {
  return (
    <Group as="details" className="c--disclosure">
      <Cluster
        as="summary"
        g="10"
        py="15"
        fz="s"
        className="c--disclosureToggle"
        hov={{ bgc: "surface", c: "text" }}
      >
        <ChevronDown size="var(--s20)" strokeWidth={1.5} aria-hidden="true" />
        {label}
      </Cluster>
      <Stack g="10" pt="5" pb="20" fz="s" className="c--disclosureBody">
        {children}
      </Stack>
    </Group>
  );
}

export function ArticleRow({ article, match }) {
  return (
    <Stack as="article" g="5" pt="20" bd-bs bdc="line">
      <Cluster jc="between" g="5">
        <Heading level="3" fz="l" lh="1.45">
          {article.title}
        </Heading>
        <Text
          key={match}
          as="span"
          fz="s"
          c={match === "一致" ? "brand" : "text-2"}
          fw="bold"
          className="c--matchStatus"
        >
          {match}
        </Text>
      </Cluster>
      <Text fz="s" c="text-2" ovw="anywhere">
        <code>{article.method}</code>
      </Text>
      <Cluster jc="between" g="5" fz="s" c="text-2">
        <Text as="span">{article.author}</Text>
        <Text as="span">
          {article.version} · {article.price} テスト USDC
        </Text>
      </Cluster>
      <Disclosure label="無料プレビュー">
        <Text lh="1.75">{article.scope}</Text>
        <Text>環境　TypeScript · テスト環境</Text>
        <Text>証拠　{article.proof}</Text>
        <Text>対象外　{article.exclusion}</Text>
      </Disclosure>
    </Stack>
  );
}

export function CaseButton({ selected, children, onClick }) {
  const reduceMotion = useReducedMotion();
  return (
    <Button
      as="button"
      type="button"
      variant="outline"
      aria-pressed={selected}
      className="c--caseButton"
      onClick={onClick}
      pos="relative"
      iso="isolate"
      bd
      bdc="controlLine"
      bgc="base"
      c={selected ? "brand" : "text"}
      fw={selected ? "bold" : undefined}
      hov={selected ? undefined : { bgc: "surface", c: "text" }}
      bdrs="10"
      py="15"
      px="10"
    >
      {selected && (
        <motion.span
          layoutId={reduceMotion ? undefined : "selected-case"}
          transition={{ duration: 0.32, ease: easeOut }}
          className="c--caseIndicator"
          aria-hidden="true"
        />
      )}
      {children}
    </Button>
  );
}

function PurchaseExample({ article }) {
  return (
    <Disclosure label="購入記録の見本">
      <Text as="blockquote" lh="1.75">
        「対象の操作に取り消し権限を追加した後、同じ呼び出しが成功した。」
      </Text>
      <Text>
        {article.author} · {article.version}
      </Text>
      <Text>支出の例　{article.price} テスト USDC</Text>
      <Text c="text-2">Hedera Testnet · サンプル取引</Text>
    </Disclosure>
  );
}

function Comparison({ active, setActive }) {
  const reduceMotion = useReducedMotion();
  const result = cases[active];
  const article = articles[0];
  return (
    <Stack as="section" aria-labelledby="comparison-title" g="20">
      <Heading id="comparison-title" level="2" fz="m">
        エラー
      </Heading>
      <LayoutGroup>
        <Columns cols={2} g="10" role="group" aria-label="エラーの例">
          {scenarios.map(([id, label]) => (
            <CaseButton key={id} selected={active === id} onClick={() => setActive(id)}>
              {label}
            </CaseButton>
          ))}
        </Columns>
      </LayoutGroup>
      <Cluster
        key={active}
        className="c--caseInput"
        px="15"
        py="10"
        g="10"
        bdrs="10"
        bgc="surface"
        c="text"
        fz="s"
      >
        <code>{result.error}</code>
        <Text as="span" c="text-2">
          {result.context}
        </Text>
      </Cluster>

      <Stack
        as="section"
        aria-labelledby="decision-title"
        g="20"
        p={["20", "30"]}
        bdrs="20"
        bgc="base"
        c="text"
        bd
        bdc="line"
        bxsh="10"
      >
        <Cluster jc="between" ai="start" g="15">
          <Stack g="5">
            <Heading id="decision-title" level="2" fz="s" c="text-2">
              照合結果
            </Heading>
            <Text fz="2xl" fw="bold" lh="1.3" className="c--decisionTitle" aria-hidden="true">
              {reduceMotion ? (
                result.label
              ) : (
                <AnimatePresence initial={false}>
                  <motion.span
                    key={result.label}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6, transition: { duration: 0.14, ease: easeOut } }}
                    transition={{ duration: 0.34, ease: easeOut }}
                  >
                    {result.label}
                  </motion.span>
                </AnimatePresence>
              )}
            </Text>
          </Stack>
          <Stack g="5" ta="end">
            <Text fz="s" c="text-2">
              支出
            </Text>
            <Text lh="1.3">
              <Text as="strong" fz="xl">
                0.00
              </Text>{" "}
              <Text as="span" fz="s">
                テスト USDC
              </Text>
            </Text>
          </Stack>
        </Cluster>
        <motion.div
          key={active}
          className="l--stack -g:20"
          initial={reduceMotion ? false : { opacity: 0.72, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduceMotion ? 0 : 0.3, ease: easeOut }}
        >
          <Text lh="1.75">{result.reason}</Text>
          <Cluster g="10" jc="between" fz="s" c="text-2">
            <Text as="span">{result.note}</Text>
            {active === "runtime" && <Text as="span">候補価格　{article.price} テスト USDC</Text>}
          </Cluster>
        </motion.div>
        {active === "runtime" && (
          <Group bd-bs bdc="line">
            <PurchaseExample article={article} />
          </Group>
        )}
        <span role="status" className="u--srOnly">
          {result.label}。{result.reason} 支出 0 テスト USDC。
        </span>
      </Stack>
    </Stack>
  );
}

function initialCase() {
  const selected = new URLSearchParams(window.location.search).get("case");
  return Object.hasOwn(cases, selected) ? selected : "runtime";
}

export default function LandingPage() {
  const [active, setActive] = useState(initialCase);
  return (
    <Group isContainer lang="ja" bgc="canvas" c="text" min-h="100vh" className="c--fetchdog">
      <Group as="header" bgc="base" c="text" bd-be bdc="line" px={["20", "35"]} py="15">
        <Wrapper contentSize="l">
          <Cluster jc="between" g="10">
            <Cluster g="10">
              <Box as="img" src={fetchdog} alt="" w="var(--s35)" h="var(--s35)" bdrs="10" />
              <Text as="span" fw="bold" fz="l">
                FetchDog
              </Text>
            </Cluster>
            <Cluster g="15" fz="s">
              <Link href={blogHref("blog")} c="brand" td="none" hov="underline">
                記事一覧
              </Link>
              <Text as="span" c="text-2">
                サンプルデータ
              </Text>
            </Cluster>
          </Cluster>
        </Wrapper>
      </Group>
      <Group as="main" px={["20", "35"]} py={["30", null, "40"]}>
        <Wrapper contentSize="l">
          <Stack g={["25", null, "35"]}>
            <Heading level="1" fz={["2xl", null, "3xl"]} lh="1.3">
              エラーと記事の照合
            </Heading>
            <WithSide sideW="var(--sz--xs)" g={["30", null, "45"]} ai="start">
              <Comparison active={active} setActive={setActive} />
              <Stack as="section" aria-labelledby="article-title" isSide g="10">
                <Heading id="article-title" level="2" fz="m">
                  検証記事
                </Heading>
                {articles.map((article, index) => (
                  <ArticleRow
                    key={article.id}
                    article={article}
                    match={cases[active].matches[index]}
                  />
                ))}
              </Stack>
            </WithSide>
          </Stack>
        </Wrapper>
      </Group>
    </Group>
  );
}
