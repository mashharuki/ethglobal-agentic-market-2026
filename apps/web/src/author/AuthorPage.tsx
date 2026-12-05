import { validateManuscript } from "@fetchdog/shared";
import { PrivyProvider, usePrivy } from "@privy-io/react-auth";
import { Cluster, Flex, Stack, Text, Wrapper } from "lism-css/react";
import { useCallback, useEffect, useState } from "react";
import { config } from "../config.ts";
import { formatUsdc } from "../receipt/receipt.ts";
import { Avatar } from "../ui/parts.tsx";
import { SiteShell } from "../ui/Shell.tsx";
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
      <SiteShell active="author">
        <Wrapper contentSize="s">
          <div className="c--empty">
            著者のログインは、まだ設定されていません（VITE_PRIVY_APP_ID）。
          </div>
        </Wrapper>
      </SiteShell>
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
      <div className="c--field">
        <label htmlFor={id}>{label}</label>
        {multiline ? (
          <textarea
            id={id}
            value={form[key]}
            onChange={(e) => set(e.target.value)}
            rows={key === "markdown" ? 12 : 3}
          />
        ) : (
          <input id={id} value={form[key]} onChange={(e) => set(e.target.value)} />
        )}
      </div>
    );
  };

  return (
    <SiteShell active="author">
      <Wrapper contentSize="m">
        <Stack g="35">
          <Stack g="10">
            <div className="c--crumb">
              <a href="./">FetchDog</a>
              <span>/</span>
              <span>著者のページ</span>
            </div>
            <h1 style={{ fontSize: "var(--fz--3xl)" }}>著者のページ</h1>
            <Text c="text-2">
              記事と、その記事が確かめたこと（検証条件）を書くと、買い手の AI
              が、条件と手元のコードを照合して選びます。
            </Text>
          </Stack>

          {!authenticated ? (
            <div className="b--card">
              <Stack g="20" p="40" ai="start">
                <Text fw="bold" fz="l">
                  メールでログインして、記事を投稿しましょう
                </Text>
                <Text c="text-2" fz="s">
                  ログインは Privy を使います。鍵は、あなたの手元だけにあります。
                </Text>
                <button type="button" className="b--btn b--btn--primary" onClick={login}>
                  ログイン
                </button>
              </Stack>
            </div>
          ) : (
            <>
              <div className="b--card">
                <Stack g="20" p="35">
                  {me === null ? (
                    <div className="c--skeleton" />
                  ) : me.registered ? (
                    <>
                      <Flex g="20" ai="center" jc="between" fxw="wrap">
                        <Flex g="15" ai="center">
                          <Avatar name={me.sellerEnsName ?? me.authorId} large />
                          <Stack g="5">
                            <Text fw="bold" fz="l">
                              {me.sellerEnsName}
                            </Text>
                            <Text fz="xs" c="text-2">
                              受け取り口座 <code>{me.payToAccountId}</code>
                            </Text>
                          </Stack>
                        </Flex>
                        <span
                          className={`b--chip ${me.usdcAssociated ? "b--chip--ok" : "b--chip--warn"}`}
                        >
                          {me.usdcAssociated
                            ? "✓ テスト USDC を受け取れます"
                            : "受け取りの準備：まだ確認できていません"}
                        </span>
                      </Flex>
                      <Cluster g="10">
                        <button type="button" className="b--btn b--btn--sm" onClick={runCheck}>
                          受け取り口座を確認する
                        </button>
                        <button
                          type="button"
                          className="b--btn b--btn--sm b--btn--ghost"
                          onClick={logout}
                        >
                          ログアウト
                        </button>
                      </Cluster>
                      {check !== null && (
                        <div className="c--notice">
                          {check.associated
                            ? "確認できました。受け取れる状態です。"
                            : `${check.reason} ${check.nextStep}`}
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      <div className="c--notice">
                        著者としてまだ登録されていません。運営に、次の ID の登録を依頼してください：
                        <code>{me.authorId}</code>
                      </div>
                      <div>
                        <button
                          type="button"
                          className="b--btn b--btn--sm b--btn--ghost"
                          onClick={logout}
                        >
                          ログアウト
                        </button>
                      </div>
                    </>
                  )}
                </Stack>
              </div>

              {me?.registered && (
                <>
                  <Stack as="section" g="20" aria-labelledby="mine-title">
                    <div className="c--sectionHead">
                      <h2 id="mine-title">自分の記事</h2>
                    </div>
                    {mine.length === 0 && (
                      <div className="c--empty">
                        まだ記事はありません。下のフォームから投稿できます。
                      </div>
                    )}
                    <Stack g="15">
                      {mine.map((v) => (
                        <div key={`${v.articleId}-${v.version}`} className="b--card">
                          <Stack g="15" p="25">
                            <Flex g="15" ai="center" jc="between" fxw="wrap">
                              <strong style={{ fontSize: "var(--fz--l)" }}>{v.title}</strong>
                              <Cluster g="10">
                                <span className="b--chip b--chip--mono">版 {v.version}</span>
                                <span className="c--price">{formatUsdc(v.priceAtomic)} USDC</span>
                              </Cluster>
                            </Flex>
                            <Cluster g="10">
                              {v.status === "unlisted" && (
                                <span className="b--chip b--chip--ng">公開停止中</span>
                              )}
                              <span
                                className={`b--chip ${v.state === "sellable" ? "b--chip--ok" : "b--chip--gold"}`}
                              >
                                {STATE_LABEL[v.state]}
                              </span>
                            </Cluster>
                            <Cluster g="10">
                              <button
                                type="button"
                                className="b--btn b--btn--sm"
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
                              </button>
                              {v.status !== "unlisted" && (
                                <button
                                  type="button"
                                  className="b--btn b--btn--sm b--btn--ghost"
                                  onClick={() => unlist(v.articleId)}
                                >
                                  公開を停止する
                                </button>
                              )}
                            </Cluster>
                          </Stack>
                        </div>
                      ))}
                    </Stack>
                  </Stack>

                  <section className="b--card" aria-labelledby="post-title">
                    <Stack g="20" p="40">
                      <div className="c--sectionHead">
                        <h2 id="post-title">
                          {reviseId === null ? "記事を投稿する" : "新しい版を書く"}
                        </h2>
                        <span className="b--chip">Markdown</span>
                      </div>
                      {reviseId !== null && (
                        <div className="c--notice">
                          新しい版として保存します。前の版の内容は表示されないので、題名・条件・価格・本文をすべて入れ直してください。
                        </div>
                      )}
                      {field("title", "題名")}
                      <Flex g="20" fxw="wrap">
                        <div style={{ flex: "2 1 14rem" }}>
                          {field("sdk", "対象 SDK（例：@bloxchain/sdk）")}
                        </div>
                        <div style={{ flex: "1 1 8rem" }}>
                          {field("sdkVersion", "対象 SDK の版（例：2.0.2）")}
                        </div>
                      </Flex>
                      {field("environment", "環境（例：Ethereum Sepolia）")}
                      {field("operation", "対象の操作（メソッドと引数の形）")}
                      <Flex g="20" fxw="wrap">
                        <div style={{ flex: "1 1 14rem" }}>
                          {field("evidenceKinds", "証拠の種類（1 行に 1 つ）", true)}
                        </div>
                        <div style={{ flex: "1 1 14rem" }}>
                          {field("exclusions", "対象外（1 行に 1 つ。例：ビルドの失敗）", true)}
                        </div>
                      </Flex>
                      {field("price", "価格（テスト USDC。例：0.01）")}
                      {field("markdown", "本文（購入者だけに見える。Markdown）", true)}
                      {missing.length > 0 && (
                        <div className="c--notice">
                          足りない項目：{missing.map(missingLabel).join("、")}
                        </div>
                      )}
                      <Cluster g="10">
                        <button type="button" className="b--btn b--btn--primary" onClick={submit}>
                          {reviseId === null ? "保存する" : "新しい版として保存する"}
                        </button>
                        {reviseId !== null && (
                          <button
                            type="button"
                            className="b--btn b--btn--ghost"
                            onClick={() => setReviseId(null)}
                          >
                            新規の投稿に戻る
                          </button>
                        )}
                      </Cluster>
                    </Stack>
                  </section>
                </>
              )}
              <div aria-live="polite">
                {message !== null && <div className="c--notice">{message}</div>}
              </div>
            </>
          )}
        </Stack>
      </Wrapper>
    </SiteShell>
  );
}
