import { Stack, Text } from "lism-css/react";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "../i18n/I18n.tsx";

// The "buy" popup. The buyer in this product is an AI: the popup shows the steps and a sentence to
// give the buyer's AI (Claude Code or Codex) with the buyer MCP registered, which is the purchase
// path that runs on the public network. A purchase from this screen with a wallet is not built yet,
// and the popup says so.

export function BuyDialog({
  open,
  onClose,
  articleId,
  version,
  price,
}: {
  open: boolean;
  onClose: () => void;
  articleId: string;
  version: number;
  price: string;
}) {
  const { t } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const [copied, setCopied] = useState(false);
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
      <Stack g="20" p="35">
        <h2 id="buy-title" style={{ fontSize: "var(--fz--xl)" }}>
          {t("buy.dialog.title")}
        </h2>
        <Text fz="s" c="text-2">
          {t("buy.dialog.lead", { price })}
        </Text>
        <ol className="c--steps">
          <li>{t("buy.dialog.step1")}</li>
          <li>{t("buy.dialog.step2")}</li>
        </ol>
        <pre className="c--dialog_prompt">{prompt}</pre>
        <ol className="c--steps" style={{ counterReset: "step 2" }}>
          <li>{t("buy.dialog.step3")}</li>
        </ol>
        <div className="c--dialog_actions">
          <button type="button" className="b--btn b--btn--primary" onClick={copy}>
            {copied ? t("buy.dialog.copied") : t("buy.dialog.copy")}
          </button>
          <button type="button" className="b--btn" disabled title={t("buy.dialog.walletSoon")}>
            {t("buy.dialog.wallet")} · {t("buy.dialog.walletSoon")}
          </button>
          <button type="button" className="b--btn b--btn--ghost" onClick={onClose}>
            {t("buy.dialog.close")}
          </button>
        </div>
      </Stack>
    </dialog>
  );
}
