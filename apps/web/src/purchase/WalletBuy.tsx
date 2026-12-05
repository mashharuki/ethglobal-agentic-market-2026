import {
  type BuyResult,
  createEnsReader,
  createMirrorClient,
  hederaIdFromLongZeroAddress,
  type PreflightReceipt,
  resolveSeller,
  toMirrorTransactionId,
} from "@fetchdog/shared";
import { PrivyProvider, usePrivy, useWallets } from "@privy-io/react-auth";
import { Stack, Text } from "lism-css/react";
import { useCallback, useEffect, useState } from "react";
import { createPublicClient, type Hex, http } from "viem";
import { sepolia } from "viem/chains";
import { config } from "../config.ts";
import { useI18n } from "../i18n/I18n.tsx";
import { Markdown } from "../markdown/Markdown.tsx";
import { formatUsdc, HASHSCAN } from "../receipt/receipt.ts";
import { type BuyerAccount, inspectBuyerAccount } from "./account.ts";
import { associateWithWallet, recoverWalletPublicKey } from "./activate.ts";
import { buyWithWallet } from "./buy.ts";

// Buying from the page with a Privy embedded wallet: log in, see the account behind the wallet, and
// when it holds the test USDC, buy. This file is loaded only when asked for (it brings Privy and the
// Hedera SDK with it).

export interface WalletBuyProps {
  articleId: string;
  version: number;
  title: string;
  sellerEnsName: string;
  priceAtomic: string;
}

export default function WalletBuy(props: WalletBuyProps) {
  const { t } = useI18n();
  if (config.privyAppId === "") {
    return <div className="c--notice">{t("wallet.notConfigured")}</div>;
  }
  return (
    <PrivyProvider
      appId={config.privyAppId}
      config={{
        loginMethods: ["email"],
        embeddedWallets: { ethereum: { createOnLogin: "users-without-wallets" } },
      }}
    >
      <WalletBuyInner {...props} />
    </PrivyProvider>
  );
}

type Purchased = Extract<BuyResult, { transactionId: string }>;
type Flow =
  | { kind: "idle" }
  | { kind: "buying" }
  | { kind: "done"; result: Purchased }
  | { kind: "stopped"; unsigned: boolean; reason: string };

function receiptHref(props: WalletBuyProps, result: Purchased): string {
  const query = new URLSearchParams({
    tx: toMirrorTransactionId(result.transactionId),
    quote: result.citation.verified ? (result.citation.quote ?? "") : "",
    title: props.title,
    version: String(result.version),
    author: props.sellerEnsName,
    price: props.priceAtomic,
    sha256: result.bodySha256,
    topic: result.hcs.topicId,
    seq: String(result.hcs.sequence),
  });
  return `?${query.toString()}`;
}

function WalletBuyInner(props: WalletBuyProps) {
  const { t } = useI18n();
  const { ready, authenticated, login, logout } = usePrivy();
  const { wallets } = useWallets();
  const wallet = wallets.find((w) => w.walletClientType === "privy");
  const [tokenId, setTokenId] = useState<string | null | undefined>(undefined);
  const [account, setAccount] = useState<BuyerAccount | null>(null);
  const [preflight, setPreflight] = useState<PreflightReceipt | null>(null);
  const [flow, setFlow] = useState<Flow>({ kind: "idle" });
  const [copied, setCopied] = useState(false);
  const [activation, setActivation] = useState<
    { kind: "idle" } | { kind: "working" } | { kind: "sent" } | { kind: "failed"; reason: string }
  >({ kind: "idle" });

  // The payment asset comes from the seller's ENS name, not from a value built into the page.
  useEffect(() => {
    let alive = true;
    resolveSeller(
      {
        ens: createEnsReader(
          createPublicClient({ chain: sepolia, transport: http(config.sepoliaRpcUrl) }),
        ),
        mirror: createMirrorClient(config.mirrorUrl),
        paymentChainId: 296,
      },
      props.sellerEnsName,
    )
      .then((outcome) => {
        if (!alive) return;
        setTokenId(
          outcome.kind === "resolved"
            ? hederaIdFromLongZeroAddress(outcome.resolution.paymentPreference.asset)
            : null,
        );
      })
      .catch(() => alive && setTokenId(null));
    return () => {
      alive = false;
    };
  }, [props.sellerEnsName]);

  const address = wallet?.address;
  const refresh = useCallback(async () => {
    if (address === undefined || !tokenId) return;
    setAccount(await inspectBuyerAccount(config.mirrorUrl, address, tokenId));
  }, [address, tokenId]);

  // Check the account now, and again every few seconds until it can pay.
  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 8000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  const signHash = async (hash: Hex): Promise<Hex> => {
    if (wallet === undefined) throw new Error("no wallet");
    const provider = (await wallet.getEthereumProvider()) as {
      request: (args: { method: string; params: unknown[] }) => Promise<unknown>;
    };
    // Called as a method of the provider: taking `request` out of it loses its `this`.
    return (await provider.request({ method: "secp256k1_sign", params: [hash] })) as Hex;
  };

  const buy = async () => {
    if (account?.kind !== "ready") return;
    setPreflight(null);
    setFlow({ kind: "buying" });
    let signatureRequested = false;
    try {
      const result = await buyWithWallet({
        articleId: props.articleId,
        version: props.version,
        priceAtomic: props.priceAtomic,
        account: { accountId: account.accountId, publicKey: account.publicKey },
        onPreflight: setPreflight,
        signHash: (hash) => {
          signatureRequested = true;
          return signHash(hash);
        },
      });
      if ("stopped" in result) {
        const detail = result.checks?.map((c) => c.detail).join(" / ");
        setFlow({
          kind: "stopped",
          unsigned: !signatureRequested,
          reason: detail ? `${result.reason} (${detail})` : result.reason,
        });
      } else setFlow({ kind: "done", result });
    } catch (error) {
      setFlow({
        kind: "stopped",
        unsigned: !signatureRequested,
        reason: error instanceof Error ? error.message : String(error),
      });
    }
  };

  // The account's first transaction: it publishes the key. The wallet signs, the page sends.
  const activate = async () => {
    if (address === undefined || !tokenId || account === null) return;
    if (account.kind !== "no_key" && account.kind !== "ready") return;
    setActivation({ kind: "working" });
    try {
      const publicKey =
        account.kind === "ready"
          ? account.publicKey
          : await recoverWalletPublicKey(address, signHash);
      await associateWithWallet({ accountId: account.accountId, tokenId, publicKey, signHash });
      setActivation({ kind: "sent" });
      // The Mirror Node shows the new key and the association a few seconds later.
      window.setTimeout(() => void refresh(), 4000);
    } catch (error) {
      setActivation({
        kind: "failed",
        reason: error instanceof Error ? error.message : String(error),
      });
    }
  };

  const copyAddress = async () => {
    if (address === undefined) return;
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // the address is selectable on screen
    }
  };

  if (!ready) return <Text>{t("wallet.loading")}</Text>;
  if (!authenticated) {
    return (
      <Stack g="15" ai="start">
        <Text fz="s" c="text-2">
          {t("wallet.lead")}
        </Text>
        <button type="button" className="b--btn b--btn--primary" onClick={login}>
          {t("wallet.login")}
        </button>
      </Stack>
    );
  }

  const receipt = preflight && (
    <table className="c--verification c--preflight">
      <caption>{t("buy.preflight")}</caption>
      <tbody>
        {[
          [t("buy.ensPayee"), preflight.ensPayee],
          [
            "ERC-8004",
            t(preflight.registryWalletMatches ? "resolve.mark.ok" : "resolve.mark.fail"),
          ],
          ["402 payTo", preflight.quotePayee],
          [t("model.asset"), preflight.asset],
          [t("common.version", { v: props.version }), props.title],
          [
            t("buy.quotedPrice"),
            /^\d+$/.test(preflight.amount) ? formatUsdc(preflight.amount) : preflight.amount,
          ],
          [t("buy.budget"), formatUsdc(props.priceAtomic) + " USDC"],
        ].map(([key, value]) => (
          <tr key={key}>
            <th scope="row">{key}</th>
            <td>{value}</td>
          </tr>
        ))}
        <tr>
          <th scope="row">{t("buy.decision")}</th>
          <td>{t(preflight.ok ? "buy.sign" : "buy.decline")}</td>
        </tr>
      </tbody>
    </table>
  );
  if (flow.kind === "done") {
    const result = flow.result;
    return (
      <Stack g="15">
        <span className="b--chip b--chip--ok">✓ {t("wallet.done")}</span>
        {receipt}
        {result.citation.verified && result.citation.quote !== null && (
          <blockquote className="c--md_note">
            <strong>{t("wallet.quote")}</strong>
            <br />「{result.citation.quote}」
          </blockquote>
        )}
        <Text fz="xs" c="text-2">
          {t(
            result.citation.verified
              ? "wallet.citationOk"
              : result.citation.reason === "no_quotable_line"
                ? "wallet.noQuote"
                : "wallet.citationNg",
          )}
        </Text>
        <div className="c--dialog_actions">
          <a className="b--btn b--btn--primary b--btn--sm" href={receiptHref(props, result)}>
            {t("wallet.receipt")}
          </a>
          <a
            className="b--btn b--btn--sm"
            href={`${HASHSCAN}/transaction/${toMirrorTransactionId(result.transactionId)}`}
            target="_blank"
            rel="noreferrer noopener"
          >
            {t("wallet.tx")}
          </a>
        </div>
        <h3 style={{ fontSize: "var(--fz--m)" }}>{t("wallet.body")}</h3>
        <div className="c--editor_preview">
          <Markdown source={result.markdown} />
        </div>
      </Stack>
    );
  }

  const price = formatUsdc(props.priceAtomic);
  let status: { tone: "ok" | "warn"; text: string } | null = null;
  if (tokenId === null) status = { tone: "warn", text: t("wallet.state.tokenUnknown") };
  else if (account !== null) {
    if (account.kind !== "ready") {
      status = { tone: "warn", text: t(`wallet.state.${account.kind}`) };
    } else if (!account.associated) {
      status = { tone: "warn", text: t("wallet.state.no_token") };
    } else if (BigInt(account.balanceAtomic) < BigInt(props.priceAtomic)) {
      status = {
        tone: "warn",
        text: t("wallet.state.low", { balance: formatUsdc(account.balanceAtomic), price }),
      };
    } else {
      status = {
        tone: "ok",
        text: t("wallet.state.ready", {
          id: account.accountId,
          balance: formatUsdc(account.balanceAtomic),
        }),
      };
    }
  }
  // A key that is not published yet, or a payment token that is not associated: one transaction fixes both.
  const needsActivation =
    !!tokenId &&
    account !== null &&
    (account.kind === "no_key" || (account.kind === "ready" && !account.associated));
  const canBuy = status?.tone === "ok" && flow.kind !== "buying";

  return (
    <Stack g="15">
      {address !== undefined && (
        <Stack g="5">
          <Text fz="xs" c="text-2">
            {t("wallet.address")}
          </Text>
          <div className="c--dialog_actions" style={{ alignItems: "center" }}>
            <code>{address}</code>
            <button type="button" className="b--btn b--btn--sm" onClick={copyAddress}>
              {copied ? t("wallet.copied") : t("wallet.copy")}
            </button>
          </div>
        </Stack>
      )}
      {status !== null && (
        <div className={`c--notice${status.tone === "ok" ? " c--notice--soft" : ""}`}>
          {status.text}
        </div>
      )}
      {needsActivation && (
        <div className="c--dialog_actions">
          <button
            type="button"
            className="b--btn b--btn--primary"
            disabled={activation.kind === "working" || activation.kind === "sent"}
            onClick={activate}
          >
            {activation.kind === "working" ? <span className="c--spin" /> : null}
            {activation.kind === "working" ? t("wallet.activating") : t("wallet.activate")}
          </button>
        </div>
      )}
      {activation.kind === "sent" && (
        <div className="c--notice c--notice--soft">{t("wallet.activated")}</div>
      )}
      {activation.kind === "failed" && (
        <div className="c--notice">{t("wallet.activateFailed", { reason: activation.reason })}</div>
      )}
      {receipt}
      {flow.kind === "stopped" && (
        <div className="c--notice" role="status">
          {flow.unsigned && (
            <div className="c--decline">
              <b aria-hidden="true">0</b>
              <span>{t("wallet.zero")}</span>
            </div>
          )}
          {t("wallet.stopped", { reason: flow.reason })}
        </div>
      )}
      <div className="c--dialog_actions">
        <button type="button" className="b--btn b--btn--gold" disabled={!canBuy} onClick={buy}>
          {flow.kind === "buying" ? <span className="c--spin" /> : null}
          {flow.kind === "buying" ? t("wallet.buying") : t("wallet.buy", { price })}
        </button>
        <button type="button" className="b--btn b--btn--sm" onClick={() => void refresh()}>
          {t("wallet.refresh")}
        </button>
        <button type="button" className="b--btn b--btn--sm b--btn--ghost" onClick={logout}>
          {t("wallet.logout")}
        </button>
      </div>
    </Stack>
  );
}
