import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { DemoPage } from "./DemoPage.tsx";
import { ReceiptPage } from "./receipt/ReceiptPage.tsx";
import "lism-css/main.css";
import "./css/index.css";

const root = document.getElementById("root");
if (root === null) throw new Error("#root is missing from index.html");

// A purchase receipt link (?tx=...) shows the receipt; everything else is the live demo page.
const search = window.location.search;
createRoot(root).render(
  <StrictMode>
    {new URLSearchParams(search).has("tx") ? <ReceiptPage search={search} /> : <DemoPage />}
  </StrictMode>,
);
