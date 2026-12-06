import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { ArticleDetail } from "./articles/ArticleDetail.tsx";
import { DemoPage } from "./DemoPage.tsx";
import { I18nProvider } from "./i18n/I18n.tsx";

const ReaderPage = lazy(() => import("./buyer/ReaderPage.tsx"));
const BuyerPage = lazy(() => import("./buyer/BuyerPage.tsx"));
const AuthorPage = lazy(() => import("./author/AuthorPage.tsx"));

import { ReceiptPage } from "./receipt/ReceiptPage.tsx";
import "lism-css/main.css";
import "./css/index.css";

const root = document.getElementById("root");
if (root === null) throw new Error("#root is missing from index.html");

// ?tx=... shows a purchase receipt, ?author opens the author's page, ?article=...&version=... an article, everything else the live demo.
const search = window.location.search;
const query = new URLSearchParams(search);
const articleId = query.get("article");
const version = Number(query.get("version") ?? "1");

function page() {
  // A receipt link carries the author's name as `author=...`, so ?tx is checked before ?author.
  if (query.has("tx")) return <ReceiptPage search={search} />;
  if (query.has("buyer"))
    return (
      <Suspense fallback={<div className="c--skeleton" />}>
        {query.get("buyer") === "legacy" ? <BuyerPage /> : <ReaderPage />}
      </Suspense>
    );
  if (query.has("author")) {
    return (
      <Suspense fallback={<div className="c--skeleton" style={{ margin: "var(--s50)" }} />}>
        <AuthorPage />
      </Suspense>
    );
  }
  if (articleId !== null && Number.isInteger(version) && version >= 1) {
    return <ArticleDetail articleId={articleId} version={version} />;
  }
  return <DemoPage />;
}

createRoot(root).render(
  <StrictMode>
    <I18nProvider>{page()}</I18nProvider>
  </StrictMode>,
);
