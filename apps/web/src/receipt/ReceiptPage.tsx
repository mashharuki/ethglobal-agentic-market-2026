import { Wrapper } from "lism-css/react";
import { SiteShell } from "../ui/Shell.tsx";
import { ReceiptView } from "./ReceiptView.tsx";
import { isValidReceipt, type Receipt } from "./receipt.ts";

// Reads a receipt from the page's query string (the buyer prints a link after a purchase), checks
// its shape, and shows it. Anything malformed is not shown as a receipt.

function fromQuery(search: string): Receipt | null {
  const q = new URLSearchParams(search);
  const receipt: Receipt = {
    quote: q.get("quote") ?? "",
    title: q.get("title") ?? "",
    version: Number(q.get("version")),
    author: q.get("author") ?? "",
    priceAtomic: q.get("price") ?? "",
    bodySha256: q.get("sha256") ?? "",
    hcs: { topicId: q.get("topic") ?? "", sequence: Number(q.get("seq")) },
    transactionId: q.get("tx") ?? "",
  };
  return isValidReceipt(receipt) ? receipt : null;
}

export function ReceiptPage({ search }: { search: string }) {
  const receipt = fromQuery(search);
  return (
    <SiteShell>
      <Wrapper contentSize="s">
        {receipt ? (
          <ReceiptView receipt={receipt} />
        ) : (
          <div className="c--empty">
            購入記録を表示できません（値が足りないか、形が正しくありません）。
          </div>
        )}
      </Wrapper>
    </SiteShell>
  );
}
