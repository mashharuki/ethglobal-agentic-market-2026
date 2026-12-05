import { Stack, Text } from "lism-css/react";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useI18n } from "../i18n/I18n.tsx";
import { formatUsdc } from "../receipt/receipt.ts";

// The "buy" popup. Two ways to buy: with a wallet right here (a Privy wallet signs the x402 payment),
// or by giving the buyer's AI (Claude Code or Codex with the buyer MCP) a sentence. The wallet part
// is loaded only when the popup opens, because it brings Privy and the Hedera SDK with it.

const WalletBuy = lazy(() => import("../purchase/WalletBuy.tsx"));

export function BuyDialog({
  open,
  onClose,
  articleId,
  version,
  title,
  sellerEnsName,
  priceAtomic,
}: {
  open: boolean;
  onClose: () => void;
  articleId: string;
  version: number;
  title: string;
  sellerEnsName: string;
  priceAtomic: string;
}) {
  const { t } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const [copied, setCopied] = useState(false);
  const price = formatUsdc(priceAtomic);
  const prompt = t("buy.dialog.prompt", { id: articleId, v: version, price });

  useEffect(() => {
    const element = dialog.current;
    if (element === null) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // the text is selectable in the box, so it can still be copied by hand
    }
  };

  return (
    <dialog ref={dialog} className="c--dialog" onClose={onClose} aria-labelledby="buy-title">
      <Stack g="25" p="35">
        <div className="c--sectionHead">
          <h2 id="buy-title">{t("wallet.title")}</h2>
          <button
            type="button"
            className="b--btn c--close"
            aria-label={t("buy.dialog.close")}
            title={t("buy.dialog.close")}
            onClick={onClose}
          >
            <span aria-hidden="true">×</span>
          </button>
        </div>
        <strong>
          {price} {t("buy.unit")}
        </strong>
        {open && (
          <Suspense fallback={<Text>{t("wallet.loading")}</Text>}>
            <WalletBuy
              articleId={articleId}
              version={version}
              title={title}
              sellerEnsName={sellerEnsName}
              priceAtomic={priceAtomic}
            />
          </Suspense>
        )}

        <details className="c--dialog_ai">
          <summary>{t("buy.dialog.or")}</summary>
          <Stack g="15" style={{ marginBlockStart: "var(--s15)" }}>
            <Text fz="s" c="text-2">
              {t("buy.dialog.lead", { price })}
            </Text>
            <ol className="c--steps">
              <li>{t("buy.dialog.step1")}</li>
              <li>{t("buy.dialog.step2")}</li>
            </ol>
            <pre className="c--dialog_prompt">{prompt}</pre>
            <div className="c--dialog_actions">
              <button type="button" className="b--btn b--btn--sm" onClick={copy}>
                {copied ? t("buy.dialog.copied") : t("buy.dialog.copy")}
              </button>
            </div>
          </Stack>
        </details>
      </Stack>
    </dialog>
  );
}
