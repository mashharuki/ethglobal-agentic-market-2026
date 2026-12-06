import { budgetConsent, hostedBuyerUrl, sha256Hex } from "@fetchdog/shared";
import {
  PrivyProvider,
  usePrivy,
  useSigners,
  useUpdateWallet,
  useWallets,
} from "@privy-io/react-auth";
import { useEffect, useRef, useState } from "react";
import { type Hex, toHex } from "viem";
import { config } from "../config.ts";
import { useI18n } from "../i18n/I18n.tsx";
import { SiteShell } from "../ui/Shell.tsx";
import { post, type Session, serveWallet } from "./session.ts";

function Budget() {
  const { login, authenticated, ready, user, getAccessToken } = usePrivy();
  const { updateWallet } = useUpdateWallet();
  const { addSigners } = useSigners();
  const [offline, setOffline] = useState(false);
  const { wallets } = useWallets();
  const wallet = wallets.find((w) => w.walletClientType === "privy");
  const { locale } = useI18n();
  const ja = locale === "ja";
  const [amount, setAmount] = useState("0.01");
  const [association, setAssociation] = useState(false);
  const [busy, setBusy] = useState(false);
  const [command, setCommand] = useState("");
  const [status, setStatus] = useState("");
  const session = useRef<Session | null>(null);
  const identity = authenticated ? wallet?.address : undefined;
  const currentIdentity = useRef(identity);
  useEffect(() => {
    currentIdentity.current = identity;
    setCommand("");
    return () => {
      currentIdentity.current = undefined;
      if (session.current) {
        session.current.active = false;
        if (!session.current.offline) void post(session.current.secret, "/stop").catch(() => {});
      }
      session.current = null;
    };
  }, [identity]);
  useEffect(() => {
    const current = session.current;
    if (!command || !current?.offline) return;
    const timeout = setTimeout(
      () => {
        setCommand("");
        setStatus("ended");
      },
      Math.max(0, current.expires - Date.now()),
    );
    return () => clearTimeout(timeout);
  }, [command]);
  const atomic = /^(?:0|1)(?:\.\d{1,6})?$/.test(amount) ? Math.round(Number(amount) * 1e6) : -1;
  async function approve() {
    if (!wallet || busy || atomic < 0 || atomic > 1e6) return;
    setBusy(true);
    setStatus("");
    let stage = "login_required";
    try {
      const secret = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) =>
        b.toString(16).padStart(2, "0"),
      ).join("");
      const token = await sha256Hex(secret);
      const expires = Date.now() + 15 * 60000;
      const address = wallet.address;
      const linked = user?.linkedAccounts.find(
        (a) =>
          a.type === "wallet" &&
          a.address.toLowerCase() === address.toLowerCase() &&
          a.walletClientType === "privy",
      );
      const walletId = offline && linked?.type === "wallet" ? (linked.id ?? undefined) : undefined;
      if (offline && !walletId) throw Error("offline_unavailable");
      const access = await getAccessToken();
      if (!access) throw Error("login_required");
      stage = "signature";
      const provider = await wallet.getEthereumProvider();
      const signature = await provider.request({
        method: "personal_sign",
        params: [
          toHex(
            budgetConsent(await sha256Hex(token), address, atomic, association, expires, walletId),
          ),
          address,
        ],
      });
      stage = "network_error";
      const approval = await post(
        secret,
        "/approve",
        { address, amount: atomic, association, expires, signature, walletId },
        access,
      );
      if (walletId) {
        try {
          const d = approval.delegation;
          if (
            d?.signerId !== config.buyerSignerId ||
            typeof d?.policyId !== "string" ||
            !d.policyId
          )
            throw Error();
          if (d.replace)
            await updateWallet(walletId, {
              additional_signers: [{ signer_id: d.signerId, override_policy_ids: [d.policyId] }],
            });
          else
            await addSigners({
              address,
              signers: [{ signerId: d.signerId, policyIds: [d.policyId] }],
            });
          await post(secret, "/activate");
        } catch {
          await post(secret, "/stop").catch(() => {});
          throw Error("offline_unavailable");
        }
      }
      if (currentIdentity.current !== address) {
        await post(secret, "/stop");
        return;
      }
      const s = { offline, secret, address, expires, remaining: atomic, association, active: true };
      session.current = s;
      // The short-lived credential goes directly to the user's terminal clipboard, never into chat.
      setCommand(
        `claude mcp add --scope local --transport http fetchdog-cloud ${hostedBuyerUrl}/mcp --header 'Authorization: Bearer ${token}'`,
      );
      if (offline) return;
      void serveWallet(
        s,
        async (hash) =>
          (await provider.request({ method: "secp256k1_sign", params: [hash] })) as Hex,
        (msg) => {
          if (session.current === s) {
            setStatus(msg);
            if (msg === "ended") setCommand("");
          }
        },
      );
    } catch (err) {
      const reason = err instanceof Error ? err.message : "";
      setStatus(
        ["offline_unavailable", "wrong_wallet", "login_required", "invalid_expiry"].includes(reason)
          ? reason
          : stage,
      );
    } finally {
      setBusy(false);
    }
  }
  async function stop() {
    const s = session.current;
    if (!s) return;
    s.active = false;
    try {
      await post(s.secret, "/stop");
    } catch (err) {
      if (!(err instanceof Error && err.message === "session_expired")) {
        setStatus("stop_failed");
        return;
      }
    }
    setCommand("");
    setStatus("ended");
  }
  return (
    <main
      className="c--console"
      style={{ maxWidth: "42rem", margin: "3rem auto", padding: "2rem" }}
    >
      <h1>Claude Code × FetchDog</h1>
      {!authenticated ? (
        <button className="b--btn" type="button" disabled={!ready} onClick={login}>
          {ja ? "Privyでウォレットを接続" : "Connect wallet with Privy"}
        </button>
      ) : (
        <>
          <p>{wallet?.address}</p>
          {command ? (
            <>
              <p>
                {session.current?.offline
                  ? ja
                    ? "接続コマンドをコピーしたら、このタブを閉じられます。"
                    : "Copy the command, then you can close this tab."
                  : ja
                    ? "このタブを開いたまま、プロジェクトのターミナルで接続コマンドを実行してください。"
                    : "Keep this tab open and run the connection command in your project terminal."}
              </p>
              <button
                type="button"
                className="b--btn"
                onClick={() =>
                  void navigator.clipboard.writeText(command).then(
                    () => setStatus("copied"),
                    () => setStatus("error"),
                  )
                }
              >
                {ja ? "接続コマンドをコピー" : "Copy connection command"}
              </button>
              <button type="button" className="b--btn" onClick={stop}>
                {ja ? "停止" : "Stop"}
              </button>
            </>
          ) : (
            <>
              <label>
                {ja ? "15分間の合計予算（テストUSDC）" : "Total budget for 15 minutes (test USDC)"}
                <input
                  value={amount}
                  inputMode="decimal"
                  onChange={(e) => setAmount(e.target.value)}
                />
              </label>
              {config.buyerSignerId && (
                <label>
                  <input
                    type="checkbox"
                    checked={offline}
                    onChange={(e) => setOffline(e.target.checked)}
                  />
                  {ja
                    ? "タブを閉じても購入を許可（15分間）"
                    : "Allow purchases after closing this tab (15 minutes)"}
                </label>
              )}
              <p>
                <label>
                  <input
                    type="checkbox"
                    checked={association}
                    onChange={(e) => setAssociation(e.target.checked)}
                  />
                  {ja
                    ? "USDCの関連付けを初回1回許可（手数料は自分のテストHBAR）"
                    : "Allow one USDC association (fee paid from my test HBAR)"}
                </label>
              </p>
              <p>
                {ja
                  ? "接続したClaudeはこの予算内で記事を自動購入し、本文を読みます。上限は1 USDCです。"
                  : "The connected Claude session can buy and read articles within this budget. Maximum 1 USDC."}
              </p>
              <button
                className="b--btn"
                type="button"
                disabled={!wallet || busy || atomic < 0 || atomic > 1e6}
                onClick={approve}
              >
                {ja ? "予算を承認" : "Approve budget"}
              </button>
            </>
          )}
        </>
      )}
      <p role="status">
        {
          {
            error: ja
              ? "コピーできませんでした。ブラウザーの権限を確認してください。"
              : "Allow clipboard access and try again.",
            offline_unavailable: ja
              ? "バックグラウンド署名を設定できませんでした。ウォレットの許可を確認してください。"
              : "Could not enable background signing. Check wallet permissions.",
            stop_failed: ja
              ? "停止を確認できませんでした。もう一度停止してください。"
              : "Stop could not be confirmed. Try again.",
            signature: ja
              ? "もう一度「予算を承認」を押し、ウォレットで署名してください。"
              : "Try again and complete the wallet signature.",
            login_required: ja
              ? "ログインの有効期限が切れました。ページを再読み込みして接続してください。"
              : "Reload this page and reconnect your wallet.",
            wrong_wallet: ja
              ? "表示中のウォレットで署名してください。"
              : "Sign with the wallet shown above.",
            invalid_expiry: ja
              ? "端末の時計を確認して、もう一度承認してください。"
              : "Check your device clock and approve again.",
            network_error: ja
              ? "承認結果を確認できませんでした。少し待って再試行してください。"
              : "Couldn’t confirm approval. Wait a moment and try again.",
            copied: ja ? "コピーしました。" : "Copied.",
            retry: ja ? "再接続中…" : "Reconnecting…",
            job: ja ? "処理結果をClaudeに返しています。" : "Returning result to Claude.",
            ended: ja ? "セッション終了" : "Session ended",
          }[status]
        }
      </p>
    </main>
  );
}
export default function BuyerPage() {
  return (
    <SiteShell active="buyer">
      <PrivyProvider
        appId={config.privyAppId}
        config={{
          loginMethods: ["email"],
          embeddedWallets: { ethereum: { createOnLogin: "all-users" } },
        }}
      >
        <Budget />
      </PrivyProvider>
    </SiteShell>
  );
}
