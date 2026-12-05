import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { ArticleDetail } from "./articles/ArticleDetail.tsx";
import { DemoPage } from "./DemoPage.tsx";

const AuthorPage = lazy(() => import("./author/AuthorPage.tsx"));

import { ReceiptPage } from "./receipt/ReceiptPage.tsx";
import "lism-css/main.css";
import "./css/index.css";

const root = document.getElementById("root");
if (root === null) throw new Error("#root is missing from index.html");

// ?author opens the author's page, ?tx=... shows a purchase receipt, ?article=...&version=... an article, everything else the live demo.
const search = window.location.search;
const query = new URLSearchParams(search);
const articleId = query.get("article");
const version = Number(query.get("version") ?? "1");

function page() {
  if (query.has("author")) {
    return (
      <Suspense fallback={<p>読み込み中…</p>}>
        <AuthorPage />
      </Suspense>
    );
  }
  if (query.has("tx")) return <ReceiptPage search={search} />;
  if (articleId !== null && Number.isInteger(version) && version >= 1) {
    return <ArticleDetail articleId={articleId} version={version} />;
  }
  return <DemoPage />;
}

createRoot(root).render(<StrictMode>{page()}</StrictMode>);
