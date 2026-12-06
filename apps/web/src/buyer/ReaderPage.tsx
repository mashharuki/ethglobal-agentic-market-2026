import { hostedBuyerUrl } from "@fetchdog/shared";
import { PrivyProvider, usePrivy } from "@privy-io/react-auth";
import { useState } from "react";
import { config } from "../config.ts";
import { useI18n } from "../i18n/I18n.tsx";
import { PendingStatus } from "../ui/parts.tsx";
import { SiteShell } from "../ui/Shell.tsx";

const install = `claude mcp add --scope local --transport http fetchdog-reader ${hostedBuyerUrl}/reader/mcp`;

function Setup() {
  const { locale, t } = useI18n();
  const ja = locale === "ja";
  const [format, setFormat] = useState<"cli" | "json">("cli");
  const [notice, setNotice] = useState("");
  const snippet =
    format === "cli"
      ? install
      : JSON.stringify(
          {
            mcpServers: {
              "fetchdog-reader": { type: "http", url: `${hostedBuyerUrl}/reader/mcp` },
            },
          },
          null,
          2,
        );
  async function copy() {
    try {
      await navigator.clipboard.writeText(snippet);
      setNotice(t("wallet.copied"));
    } catch {
      setNotice(ja ? "コードを選択してコピーしてください。" : "Select the code to copy it.");
    }
  }
  return (
    <>
      <fieldset className="reader-formats" aria-label={ja ? "設定方法" : "Setup method"}>
        {(["cli", "json"] as const).map((value) => (
          <button
            type="button"
            className="b--btn"
            key={value}
            aria-pressed={format === value}
            onClick={() => {
              setFormat(value);
              setNotice("");
            }}
          >
            {value === "cli" ? (ja ? "ターミナル" : "Terminal") : ".mcp.json"}
          </button>
        ))}
      </fieldset>
      <div>
        <p>
          {format === "cli"
            ? ja
              ? "プロジェクトのフォルダで実行します。"
              : "Run in your project folder."
            : ja
              ? "プロジェクト直下の .mcp.json に追加します。"
              : "Add this entry to .mcp.json in your project root."}
        </p>
        <pre className="reader-install">
          <code>{snippet}</code>
        </pre>
        <button className="b--btn" type="button" onClick={copy}>
          {t("wallet.copy")}
        </button>{" "}
        <span role="status">{notice}</span>
      </div>
      <p>
        {ja ? "Claude Codeを開き、" : "Open Claude Code and select "}
        <code>/mcp → fetchdog-reader → Authenticate</code>
        {ja ? " でログインします。" : " to sign in."}
      </p>
    </>
  );
}

function Consent({ challenge }: { challenge: string }) {
  const { ready, authenticated, login, logout, user, getAccessToken } = usePrivy();
  const { locale, t } = useI18n();
  const ja = locale === "ja";
  const [budget, setBudget] = useState("0.01");
  const [association, setAssociation] = useState(false);
  const [phase, setPhase] = useState<"preparing" | "returning" | null>(null);
  const busy = phase !== null;
  const [message, setMessage] = useState("");
  const amount = Math.round(Number(budget) * 1000000);
  const valid = /^(0|1)(\.\d{1,6})?$/.test(budget) && amount <= 1000000;
  async function approve() {
    if (!valid || busy) return;
    setPhase("preparing");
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
      setPhase("returning");
      window.location.assign(target.href);
    } catch {
      setPhase(null);
      setMessage(
        ja
          ? "接続できませんでした。Claude Code の /mcp から認証をやり直してください。"
          : "Couldn’t connect. Restart authentication from /mcp in Claude Code.",
      );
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
            <input
              inputMode="decimal"
              value={budget}
              disabled={busy}
              onChange={(e) => setBudget(e.target.value)}
            />
          </label>
          <label className="buyer-option">
            <input
              type="checkbox"
              checked={association}
              disabled={busy}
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
            {ja ? "予算を承認してClaudeに戻る" : "Approve budget and return to Claude"}
          </button>
          <p role="status" className="buyer-notice">
            {message}
          </p>
        </>
      )}
      <PendingStatus
        message={
          phase === "preparing"
            ? t("reader.preparingWallet")
            : phase === "returning"
              ? t("reader.returning")
              : !ready
                ? t("setup.preparingSignIn")
                : ""
        }
      />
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
            <h1>
              {challenge
                ? "Claude Code × FetchDog"
                : ja
                  ? "Claude Codeに接続"
                  : "Connect Claude Code"}
            </h1>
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
            <Setup />
          )}
        </section>
      </main>
    </SiteShell>
  );
}
