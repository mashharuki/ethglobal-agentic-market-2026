import { hostedBuyerUrl } from "@fetchdog/shared";
import { PrivyProvider, usePrivy } from "@privy-io/react-auth";
import { useState } from "react";
import { config } from "../config.ts";
import { useI18n } from "../i18n/I18n.tsx";
import { SiteShell } from "../ui/Shell.tsx";

const install = `claude mcp add --scope local --transport http fetchdog-reader ${hostedBuyerUrl}/reader/mcp`;

function Consent({ challenge }: { challenge: string }) {
  const { ready, authenticated, login, logout, user, getAccessToken } = usePrivy();
  const ja = useI18n().locale === "ja";
  const [budget, setBudget] = useState("0.01");
  const [association, setAssociation] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const amount = Math.round(Number(budget) * 1000000);
  const valid = /^(0|1)(\.\d{1,6})?$/.test(budget) && amount <= 1000000;
  async function approve() {
    if (!valid || busy) return;
    setBusy(true);
    setMessage("");
    try {
      const token = await getAccessToken();
      if (!token) throw Error();
      const response = await fetch(`${hostedBuyerUrl}/reader/approve`, {
        method: "POST",
        redirect: "error",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ challenge, amount, association }),
      });
      if (!response.ok) throw Error();
      const target = new URL((await response.json()).redirectTo);
      if (
        target.protocol !== "http:" ||
        !["127.0.0.1", "localhost", "[::1]"].includes(target.hostname) ||
        !target.port ||
        target.username ||
        target.password
      )
        throw Error();
      window.location.assign(target.href);
    } catch {
      setMessage(
        ja
          ? "接続できませんでした。Claude Code の /mcp から認証をやり直してください。"
          : "Couldn’t connect. Restart authentication from /mcp in Claude Code.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <p>
        {ja
          ? "FetchDogが管理する読み手専用のテストウォレットを使います。同じメールで次回も同じ残高を使えます。"
          : "FetchDog manages a separate test wallet for you. Sign in with the same email to use its balance again."}
      </p>
      {!authenticated ? (
        <button type="button" className="b--btn buyer-approve" disabled={!ready} onClick={login}>
          {ja ? "読み手としてログイン" : "Sign in as a reader"}
        </button>
      ) : (
        <>
          <p>
            {user?.email?.address}{" "}
            <button type="button" className="b--btn" disabled={busy} onClick={() => void logout()}>
              {ja ? "アカウントを切り替える" : "Switch account"}
            </button>
          </p>
          <label className="buyer-budget">
            {ja ? "15分間の購入予算（最大1テストUSDC）" : "15-minute budget (up to 1 test USDC)"}
            <input inputMode="decimal" value={budget} onChange={(e) => setBudget(e.target.value)} />
          </label>
          <label className="buyer-option">
            <input
              type="checkbox"
              checked={association}
              onChange={(e) => setAssociation(e.target.checked)}
            />
            {ja
              ? "初回のUSDC関連付けを許可（専用ウォレットのテストHBARを使用）"
              : "Allow USDC association using this wallet’s test HBAR"}
          </label>
          <button
            type="button"
            className="b--btn buyer-approve"
            disabled={!ready || busy || !valid}
            onClick={approve}
          >
            {busy
              ? ja
                ? "接続中…"
                : "Connecting…"
              : ja
                ? "予算を承認してClaudeに戻る"
                : "Approve budget and return to Claude"}
          </button>
          <p role="status" className="buyer-notice">
            {message}
          </p>
        </>
      )}
    </>
  );
}

export default function ReaderPage() {
  const challenge = new URLSearchParams(window.location.hash.slice(1)).get("reader");
  const ja = useI18n().locale === "ja";
  return (
    <SiteShell active="buyer">
      <main className="buyer-wrap">
        <section className="buyer-card">
          <header className="buyer-head">
            <h1>Claude Code × FetchDog</h1>
          </header>
          {challenge ? (
            <PrivyProvider
              appId={config.privyAppId}
              config={{
                loginMethods: ["email"],
                embeddedWallets: { ethereum: { createOnLogin: "off" } },
              }}
            >
              <Consent challenge={challenge} />
            </PrivyProvider>
          ) : (
            <>
              <p>
                {ja
                  ? "ターミナルで読み手用MCPを追加します。"
                  : "Add the reader MCP from your terminal."}
              </p>
              <code className="reader-install">{install}</code>
              <p>
                {ja
                  ? "Claude Codeで /mcp → fetchdog-reader → Authenticate を選び、Privyにログインして予算を決めます。"
                  : "In Claude Code, open /mcp → fetchdog-reader → Authenticate. Sign in with Privy and choose a budget."}
              </p>
            </>
          )}
        </section>
      </main>
    </SiteShell>
  );
}
