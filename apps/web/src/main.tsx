import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ReceiptPage } from "./receipt/ReceiptPage";
import "lism-css/main.css";
import "./css/index.css";

const root = document.getElementById("root");
if (root === null) throw new Error("#root is missing from index.html");

createRoot(root).render(
  <StrictMode>
    <ReceiptPage search={window.location.search} />
  </StrictMode>,
);
