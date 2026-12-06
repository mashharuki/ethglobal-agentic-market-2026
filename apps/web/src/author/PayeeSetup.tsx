import { useWallets } from "@privy-io/react-auth";
import { useRef, useState } from "react";
import type { Hex } from "viem";
import { config } from "../config.ts";
import { useI18n } from "../i18n/I18n.tsx";
import { PendingStatus } from "../ui/parts.tsx";
import { associatePayee } from "./associate.ts";

interface Props {
  accountId: string;
  associated: boolean;
  call: (path: string, init: RequestInit) => Promise<Response>;
  update: (associated: boolean) => void;
}

export function PayeeSetup({ accountId, associated, call, update }: Props) {
  const { t } = useI18n();
  const { wallets, ready } = useWallets();
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [notice, setNotice] = useState<Parameters<typeof t>[0] | null>(null);
  async function check() {
    const response = await call("/api/me/check", { method: "POST" });
    if (!response.ok) throw Error("check_failed");
    const result = await response.json();
    if (result.accountId !== accountId || typeof result.associated !== "boolean")
      throw Error("check_failed");
    update(result.associated);
    return result;
  }
  async function run() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setNotice(null);
    try {
      const result = await check();
      if (result.associated) {
        setSubmitted(false);
        return setNotice("author.checked");
      }
      if (associated) return;
      if (!submitted) {
        const wallet = wallets.find((w) => w.walletClientType === "privy");
        if (!wallet) throw Error("wallet_mismatch");
        const provider = await wallet.getEthereumProvider();
        await associatePayee(
          config.mirrorUrl,
          wallet.address,
          accountId,
          result.tokenId,
          async (hash) =>
            (await provider.request({ method: "secp256k1_sign", params: [hash] })) as Hex,
        );
        setSubmitted(true);
      }
      setNotice("author.assocPending");
      for (let attempt = 0; attempt < 5; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        if ((await check()).associated) {
          setSubmitted(false);
          return setNotice("author.checked");
        }
      }
      setNotice("author.assocAwaiting");
    } catch (error) {
      setNotice(
        error instanceof Error && error.message === "wallet_mismatch"
          ? "author.assocWallet"
          : "author.assocFailed",
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <div>
      <button type="button" className="b--btn b--btn--sm" disabled={busy || !ready} onClick={run}>
        {t(associated || submitted ? "author.check" : "author.associate")}
      </button>
      {!associated && !submitted && <p>{t("author.assocFee")}</p>}
      <PendingStatus message={busy ? t(notice ?? "author.assocWorking") : ""} />
      {!busy && notice && <p role="status">{t(notice)}</p>}
    </div>
  );
}
