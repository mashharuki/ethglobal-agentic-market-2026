import { validateManuscript } from "@fetchdog/shared";
import { PrivyProvider, usePrivy } from "@privy-io/react-auth";
import { Heading, Stack, Text, Wrapper } from "lism-css/react";
import { useCallback, useEffect, useState } from "react";
import { config } from "../config.ts";
import { formatUsdc } from "../receipt/receipt.ts";
import { buildManuscript, type ManuscriptForm, missingLabel } from "./form.ts";

// The author's screens (US3): log in with Privy, see who you are, check that your payee account can
// receive the payment asset, post an article with its verification conditions, revise it into a new
// version, and unlist it. Every call carries the Privy access token; the API checks it and that the
// article is yours. This page is loaded only when asked for (it brings the Privy SDK with it).

interface Me {
  authorId: string;
  registered: boolean;
  sellerEnsName?: string;
  payToAccountId?: string;
  usdcAssociated?: boolean;
  usdcCheckedAt?: string | null;
}
interface OwnVersion {
  articleId: string;
  status: "draft" | "published" | "unlisted";
  version: number;
  title: string;
  priceAtomic: string;
  state: "stored" | "hcs_pending" | "sellable";
}
interface Check {
  associated: boolean;
  accountId: string;
  reason?: string;
  nextStep?: string;
}

const STATE_LABEL: Record<OwnVersion["state"], string> = {
  stored: "保存済み（版の記録を待っています。販売前）",
  hcs_pending: "版の記録を確認中",
  sellable: "販売中",
};
const EMPTY_FORM: ManuscriptForm = {
  title: "",
  markdown: "",
  price: "0.01",
  sdk: "",
  sdkVersion: "",
  environment: "",
  operation: "",
  evidenceKinds: "",
  exclusions: "",
};

export default function AuthorPage() {
  if (config.privyAppId === "") {
    return (
      <Wrapper contentSize="s" p="30">
        <Text>著者のログインは、まだ設定されていません（VITE_PRIVY_APP_ID）。</Text>
      </Wrapper>
    );
  }
  return (
    <PrivyProvider appId={config.privyAppId} config={{ loginMethods: ["email"] }}>
      <AuthorApp />
    </PrivyProvider>
  );
}

function AuthorApp() {
  const { ready, authenticated, login, logout, getAccessToken } = usePrivy();
  const [me, setMe] = useState<Me | null>(null);
  const [mine, setMine] = useState<OwnVersion[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [check, setCheck] = useState<Check | null>(null);
  const [form, setForm] = useState<ManuscriptForm>(EMPTY_FORM);
  const [reviseId, setReviseId] = useState<string | null>(null);
  const [missing, setMissing] = useState<string[]>([]);

  const call = useCallback(
    async (path: string, init: RequestInit = {}) => {
      const token = await getAccessToken();
      return fetch(`${config.apiBaseUrl}${path}`, {
        ...init,
        headers: {
          "content-type": "application/json",
          Authorization: `Bearer ${token ?? ""}`,
          ...(init.headers ?? {}),
        },
      });
    },
    [getAccessToken],
  );

  const reload = useCallback(async () => {
    const meResponse = await call("/api/me");
    if (!meResponse.ok) return setMessage("自分の情報を読み込めませんでした。");
    const info = (await meResponse.json()) as Me;
    setMe(info);
    if (info.registered) {
      const list = await call("/api/me/articles");
      if (list.ok) setMine((await list.json()) as OwnVersion[]);
    }
  }, [call]);

  useEffect(() => {
    if (authenticated) void reload();
  }, [authenticated, reload]);

  if (!ready)
    return (
      <Wrapper contentSize="s" p="30">
        <Text>読み込み中…</Text>
      </Wrapper>
    );

  const submit = async () => {
    const manuscript = buildManuscript(form);
    const verdict = validateManuscript(manuscript);
    if (!verdict.ok) {
      setMissing(verdict.missing);
      return setMessage(null);
    }
    setMissing([]);
    const response = await call(reviseId === null ? "/api/articles" : `/api/articles/${reviseId}`, {
      method: reviseId === null ? "POST" : "PUT",
      body: JSON.stringify(manuscript),
    });
    const body = (await response.json().catch(() => ({}))) as {
      missing?: string[];
      error?: string;
      version?: number;
    };
    if (response.status === 422) return setMissing(body.missing ?? []);
    if (!response.ok)
      return setMessage(`投稿できませんでした（${body.error ?? response.status}）。`);
    setMessage(
      `版 ${body.version} を保存しました。版の記録（HCS）が確認されると、販売が始まります。運営が記録の手続きを行います。`,
    );
    setForm(EMPTY_FORM);
    setReviseId(null);
    await reload();
  };

  const unlist = async (articleId: string) => {
    const response = await call(`/api/articles/${articleId}`, { method: "DELETE" });
    setMessage(
      response.ok
        ? "公開を停止しました（購入済みの版は購入者に残ります）。"
        : "公開を停止できませんでした。",
    );
    await reload();
  };

  const runCheck = async () => {
    const response = await call("/api/me/check", { method: "POST" });
    if (response.ok) setCheck((await response.json()) as Check);
    else
      setMessage("受け取り口座を確認できませんでした。しばらくしてから、もう一度お試しください。");
    await reload();
  };

  const field = (key: keyof ManuscriptForm, label: string, multiline = false) => {
    const id = `field-${key}`;
    const set = (value: string) => setForm({ ...form, [key]: value });
    return (
      <div style={{ marginBottom: 10 }}>
        <label htmlFor={id} style={{ display: "block" }}>
          {label}
        </label>
        {multiline ? (
          <textarea
            id={id}
            value={form[key]}
            onChange={(e) => set(e.target.value)}
            rows={key === "markdown" ? 10 : 3}
            style={{ width: "100%" }}
          />
        ) : (
          <input
            id={id}
            value={form[key]}
            onChange={(e) => set(e.target.value)}
            style={{ width: "100%" }}
          />
        )}
      </div>
    );
  };

  return (
    <Wrapper contentSize="s" p="30">
      <Stack g="25">
        <Stack g="5">
          <Heading level="1" fz="xl">
            著者のページ
          </Heading>
          <a href="./">← 公開デモへ</a>
        </Stack>

        {!authenticated ? (
          <button type="button" onClick={login}>
            ログイン
          </button>
        ) : (
          <>
            <Stack g="5">
              {me === null ? (
                <Text>読み込み中…</Text>
              ) : me.registered ? (
                <>
                  <Text>
                    {me.sellerEnsName}（受け取り口座 {me.payToAccountId}）
                  </Text>
                  <Text c="text-2" fz="s">
                    受け取りの準備：
                    {me.usdcAssociated ? "テスト USDC を受け取れます" : "まだ確認できていません"}
                  </Text>
                  <div>
                    <button type="button" onClick={runCheck}>
                      受け取り口座を確認する
                    </button>
                  </div>
                  {check !== null && (
                    <Text>
                      {check.associated
                        ? "確認できました。受け取れる状態です。"
                        : `${check.reason} ${check.nextStep}`}
                    </Text>
                  )}
                </>
              ) : (
                <Text>
                  著者としてまだ登録されていません。運営に、次の ID の登録を依頼してください：
                  <code>{me.authorId}</code>
                </Text>
              )}
              <div>
                <button type="button" onClick={logout}>
                  ログアウト
                </button>
              </div>
            </Stack>

            {me?.registered && (
              <>
                <Stack as="section" g="10" aria-labelledby="mine-title">
                  <Heading id="mine-title" level="2" fz="m">
                    自分の記事
                  </Heading>
                  {mine.length === 0 && <Text>まだ記事はありません。</Text>}
                  <ul style={{ listStyle: "none", padding: 0 }}>
                    {mine.map((v) => (
                      <li
                        key={`${v.articleId}-${v.version}`}
                        style={{ padding: "6px 0", borderBottom: "1px solid #e5e4e7" }}
                      >
                        <strong>{v.title}</strong>（版 {v.version}・{formatUsdc(v.priceAtomic)}{" "}
                        テスト USDC）
                        <div style={{ fontSize: "0.85em", opacity: 0.75 }}>
                          {v.status === "unlisted" ? "公開停止中・" : ""}
                          {STATE_LABEL[v.state]}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setReviseId(v.articleId);
                            setMessage(`${v.title} の新しい版を書きます。`);
                            // The form is below the list: bring it into view, or nothing seems to happen.
                            requestAnimationFrame(() => {
                              document
                                .getElementById("post-title")
                                ?.scrollIntoView({ behavior: "smooth", block: "start" });
                              document
                                .getElementById("field-title")
                                ?.focus({ preventScroll: true });
                            });
                          }}
                        >
                          この記事を改訂する
                        </button>{" "}
                        {v.status !== "unlisted" && (
                          <button type="button" onClick={() => unlist(v.articleId)}>
                            公開を停止する
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                </Stack>

                <Stack as="section" g="10" aria-labelledby="post-title">
                  <Heading id="post-title" level="2" fz="m">
                    {reviseId === null ? "記事を投稿する" : "新しい版を書く"}
                  </Heading>
                  {reviseId !== null && (
                    <Text>
                      新しい版として保存します。前の版の内容は表示されないので、題名・条件・価格・本文をすべて入れ直してください。
                    </Text>
                  )}
                  {field("title", "題名")}
                  {field("sdk", "対象 SDK（例：@bloxchain/sdk）")}
                  {field("sdkVersion", "対象 SDK の版（例：2.0.2）")}
                  {field("environment", "環境（例：Ethereum Sepolia）")}
                  {field("operation", "対象の操作（メソッドと引数の形）")}
                  {field("evidenceKinds", "証拠の種類（1 行に 1 つ）", true)}
                  {field("exclusions", "対象外（1 行に 1 つ。例：ビルドの失敗）", true)}
                  {field("price", "価格（テスト USDC。例：0.01）")}
                  {field("markdown", "本文（購入者だけに見える。Markdown）", true)}
                  {missing.length > 0 && (
                    <Text>足りない項目：{missing.map(missingLabel).join("、")}</Text>
                  )}
                  <div>
                    <button type="button" onClick={submit}>
                      {reviseId === null ? "保存する" : "新しい版として保存する"}
                    </button>{" "}
                    {reviseId !== null && (
                      <button type="button" onClick={() => setReviseId(null)}>
                        新規の投稿に戻る
                      </button>
                    )}
                  </div>
                </Stack>
              </>
            )}
            <div aria-live="polite">{message !== null && <Text>{message}</Text>}</div>
          </>
        )}
      </Stack>
    </Wrapper>
  );
}
