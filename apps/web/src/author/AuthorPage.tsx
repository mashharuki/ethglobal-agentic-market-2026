import { validateManuscript } from "@fetchdog/shared";
import { PrivyProvider, usePrivy } from "@privy-io/react-auth";
import { Cluster, Flex, Stack, Text, Wrapper } from "lism-css/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { config } from "../config.ts";
import { useI18n } from "../i18n/I18n.tsx";
import { Markdown } from "../markdown/Markdown.tsx";
import { formatUsdc } from "../receipt/receipt.ts";
import { Avatar } from "../ui/parts.tsx";
import { SiteShell } from "../ui/Shell.tsx";
import {
  buildManuscript,
  formExcerpt,
  formFromSaved,
  type ManuscriptForm,
  missingLabel,
  type SavedManuscript,
} from "./form.ts";
import { RegisterName } from "./RegisterName.tsx";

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

const STATE_KEY = {
  stored: "author.state.stored",
  hcs_pending: "author.state.hcs_pending",
  sellable: "author.state.sellable",
} as const;
const EMPTY_FORM: ManuscriptForm = {
  title: "",
  markdown: "",
  price: "0.01",
  topics: "",
  sdk: "",
  sdkVersion: "",
  environment: "",
  operation: "",
  evidenceKinds: "",
  exclusions: "",
};

export default function AuthorPage() {
  const { t } = useI18n();
  if (config.privyAppId === "") {
    return (
      <SiteShell active="author">
        <Wrapper contentSize="s">
          <div className="c--empty">{t("author.notConfigured")}</div>
        </Wrapper>
      </SiteShell>
    );
  }
  return (
    <PrivyProvider
      appId={config.privyAppId}
      config={{
        loginMethods: ["email"],
        embeddedWallets: { ethereum: { createOnLogin: "all-users" } },
      }}
    >
      <AuthorApp />
    </PrivyProvider>
  );
}

function AuthorApp() {
  const { t, rich } = useI18n();
  const { ready, authenticated, login, logout, getAccessToken } = usePrivy();
  const [me, setMe] = useState<Me | null>(null);
  const [mine, setMine] = useState<OwnVersion[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [check, setCheck] = useState<Check | null>(null);
  const [view, setView] = useState<"mine" | "new" | "revision">(() =>
    new URLSearchParams(window.location.search).get("author") === "new" ? "new" : "mine",
  );
  const [newForm, setNewForm] = useState<ManuscriptForm>(EMPTY_FORM);
  const [revisionForm, setRevisionForm] = useState<ManuscriptForm>(EMPTY_FORM);
  const [busy, setBusy] = useState(false);
  const bodyEditor = useRef<HTMLTextAreaElement>(null);
  const [form, setForm] =
    view === "revision" ? [revisionForm, setRevisionForm] : [newForm, setNewForm];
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
    if (!meResponse.ok) return setMessage(t("author.msg.loadFailed"));
    const info = (await meResponse.json()) as Me;
    setMe(info);
    if (info.registered) {
      const list = await call("/api/me/articles");
      if (list.ok) setMine((await list.json()) as OwnVersion[]);
    }
  }, [call, t]);

  useEffect(() => {
    if (authenticated) void reload();
  }, [authenticated, reload]);

  if (!ready)
    return (
      <Wrapper contentSize="s" p="30">
        <Text>…</Text>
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
    setBusy(true);
    try {
      const revising = view === "revision";
      const response = await call(!revising ? "/api/articles" : `/api/articles/${reviseId}`, {
        method: !revising ? "POST" : "PUT",
        body: JSON.stringify(manuscript),
      });
      const body = (await response.json().catch(() => ({}))) as {
        missing?: string[];
        error?: string;
        version?: number;
      };
      if (response.status === 422) return setMissing(body.missing ?? []);
      if (!response.ok)
        return setMessage(t("author.msg.postFailed", { reason: body.error ?? response.status }));
      setMessage(t("author.msg.saved", { v: body.version ?? "" }));
      setForm(EMPTY_FORM);
      if (revising) setReviseId(null);
      setView("mine");
      await reload();
    } catch {
      setMessage(t("author.msg.loadFailed"));
    } finally {
      setBusy(false);
    }
  };

  const unlist = async (articleId: string) => {
    const response = await call(`/api/articles/${articleId}`, { method: "DELETE" });
    setMessage(response.ok ? t("author.msg.unlisted") : t("author.msg.unlistFailed"));
    await reload();
  };

  const runCheck = async () => {
    const response = await call("/api/me/check", { method: "POST" });
    if (response.ok) setCheck((await response.json()) as Check);
    else setMessage(t("author.msg.checkFailed"));
    await reload();
  };

  const switchView = (next: typeof view) => {
    setMessage(null);
    setMissing([]);
    setView(next);
  };

  const startRevision = async (v: OwnVersion) => {
    if (reviseId === v.articleId) return switchView("revision");
    setBusy(true);
    try {
      const response = await call(`/api/me/articles/${encodeURIComponent(v.articleId)}`);
      if (!response.ok) throw new Error("revision unavailable");
      setRevisionForm(formFromSaved((await response.json()) as SavedManuscript));
      setReviseId(v.articleId);
      switchView("revision");
      document.getElementById("author-views")?.scrollIntoView({ block: "center" });
      requestAnimationFrame(() =>
        document.getElementById("field-title")?.focus({ preventScroll: true }),
      );
    } catch {
      setMessage(t("author.msg.draftFailed"));
    } finally {
      setBusy(false);
    }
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
      <Wrapper contentSize="l">
        <Stack g="35">
          <Stack g="10">
            <div className="c--crumb">
              <a href="./">FetchDog</a>
              <span>/</span>
              <span>{t("author.crumb")}</span>
            </div>
            <h1 style={{ fontSize: "var(--fz--3xl)" }}>{t("author.crumb")}</h1>
            <Text c="text-2">{t("author.lead")}</Text>
          </Stack>

          {!authenticated ? (
            <div className="b--card">
              <Stack g="20" p="40" ai="start">
                <Text fw="bold" fz="l">
                  {t("author.loginHead")}
                </Text>
                <Text c="text-2" fz="s">
                  {t("author.loginNote")}
                </Text>
                <button type="button" className="b--btn b--btn--primary" onClick={login}>
                  {t("author.login")}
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
                              {rich("author.payTo", { id: me.payToAccountId ?? "" })}
                            </Text>
                          </Stack>
                        </Flex>
                        <span
                          className={`b--chip ${me.usdcAssociated ? "b--chip--ok" : "b--chip--warn"}`}
                        >
                          {me.usdcAssociated ? t("author.ready") : t("author.notReady")}
                        </span>
                      </Flex>
                      <Cluster g="10">
                        <button type="button" className="b--btn b--btn--sm" onClick={runCheck}>
                          {t("author.check")}
                        </button>
                        <button
                          type="button"
                          className="b--btn b--btn--sm b--btn--ghost"
                          onClick={logout}
                        >
                          {t("author.logout")}
                        </button>
                      </Cluster>
                      {check !== null && (
                        <div className="c--notice">
                          {check.associated
                            ? t("author.checked")
                            : `${check.reason} ${check.nextStep}`}
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      <RegisterName
                        key={me.authorId}
                        author={me.authorId}
                        call={call}
                        reload={reload}
                      />
                      <div>
                        <button
                          type="button"
                          className="b--btn b--btn--sm b--btn--ghost"
                          onClick={logout}
                        >
                          {t("author.logout")}
                        </button>
                      </div>
                    </>
                  )}
                </Stack>
              </div>

              {me?.registered && (
                <>
                  <Cluster g="10" id="author-views" role="group" aria-label={t("author.crumb")}>
                    {(["mine", "new", "revision"] as const).map((next) => {
                      if (next === "revision" && reviseId === null) return null;
                      return (
                        <button
                          key={next}
                          type="button"
                          aria-pressed={view === next}
                          disabled={busy}
                          className={`b--btn b--btn--sm ${view === next ? "b--btn--primary" : ""}`}
                          onClick={() => switchView(next)}
                        >
                          {t(
                            next === "mine"
                              ? "author.mine"
                              : next === "new"
                                ? "author.newPost"
                                : "author.formRevise",
                          )}
                        </button>
                      );
                    })}
                  </Cluster>
                  <div aria-live="polite">
                    {message !== null && <div className="c--notice">{message}</div>}
                  </div>
                  {view === "mine" ? (
                    <Stack as="section" g="20" aria-labelledby="mine-title">
                      <div className="c--sectionHead">
                        <h2 id="mine-title">{t("author.mine")}</h2>
                      </div>
                      {mine.length === 0 && <div className="c--empty">{t("author.noneYet")}</div>}
                      <Stack g="15">
                        {mine.map((v) => (
                          <div key={`${v.articleId}-${v.version}`} className="b--card">
                            <Stack g="15" p="25">
                              <Flex g="15" ai="center" jc="between" fxw="wrap">
                                <strong style={{ fontSize: "var(--fz--l)" }}>{v.title}</strong>
                                <Cluster g="10">
                                  <span className="b--chip b--chip--mono">
                                    {t("common.version", { v: v.version })}
                                  </span>
                                  <span className="c--price">{formatUsdc(v.priceAtomic)} USDC</span>
                                </Cluster>
                              </Flex>
                              <Cluster g="10">
                                {v.status === "unlisted" && (
                                  <span className="b--chip b--chip--ng">
                                    {t("author.unlisted")}
                                  </span>
                                )}
                                <span
                                  className={`b--chip ${v.state === "sellable" ? "b--chip--ok" : "b--chip--gold"}`}
                                >
                                  {t(STATE_KEY[v.state])}
                                </span>
                              </Cluster>
                              <Cluster g="10">
                                <button
                                  type="button"
                                  className="b--btn b--btn--sm"
                                  disabled={busy}
                                  onClick={() => void startRevision(v)}
                                >
                                  {t("author.revise")}
                                </button>
                                {v.status !== "unlisted" && (
                                  <button
                                    type="button"
                                    className="b--btn b--btn--sm b--btn--ghost"
                                    onClick={() => unlist(v.articleId)}
                                  >
                                    {t("author.unlist")}
                                  </button>
                                )}
                              </Cluster>
                            </Stack>
                          </div>
                        ))}
                      </Stack>
                    </Stack>
                  ) : (
                    <section className="b--card" aria-labelledby="post-title">
                      <Stack g="20" p="40">
                        <div className="c--sectionHead">
                          <h2 id="post-title">
                            {view === "new" ? t("author.formNew") : t("author.formRevise")}
                          </h2>
                          <span className="b--chip">Markdown</span>
                        </div>
                        {view === "revision" && (
                          <div className="c--notice">{t("author.reviseNote")}</div>
                        )}
                        {form.topics === undefined && (
                          <button
                            type="button"
                            className="b--btn b--btn--sm"
                            onClick={() => setForm({ ...form, topics: "" })}
                          >
                            {t("form.convert")}
                          </button>
                        )}
                        {field("title", t("form.title"))}
                        {form.topics !== undefined ? (
                          field("topics", t("form.topics"))
                        ) : (
                          <>
                            <Flex g="20" fxw="wrap">
                              <div style={{ flex: "2 1 14rem" }}>{field("sdk", t("form.sdk"))}</div>
                              <div style={{ flex: "1 1 8rem" }}>
                                {field("sdkVersion", t("form.sdkVersion"))}
                              </div>
                            </Flex>
                            {field("environment", t("form.environment"))}
                            {field("operation", t("form.operation"))}
                            <Flex g="20" fxw="wrap">
                              <div style={{ flex: "1 1 14rem" }}>
                                {field("evidenceKinds", t("form.evidenceKinds"), true)}
                              </div>
                              <div style={{ flex: "1 1 14rem" }}>
                                {field("exclusions", t("form.exclusions"), true)}
                              </div>
                            </Flex>
                          </>
                        )}
                        <details>
                          <summary>
                            {t("form.saleSettings")} · {form.price} USDC
                          </summary>
                          {field("price", t("form.price"))}
                        </details>
                        <div className="c--field c--editor">
                          <div className="c--editor_pane">
                            <div className="c--editor_label">
                              <label htmlFor="field-markdown">
                                {form.topics === undefined ? t("form.markdown") : t("form.body")}
                              </label>
                              <span>Markdown</span>
                            </div>
                            <textarea
                              ref={bodyEditor}
                              id="field-markdown"
                              value={form.markdown}
                              onChange={(e) => setForm({ ...form, markdown: e.target.value })}
                              spellCheck={false}
                            />
                          </div>
                          <div className="c--editor_pane">
                            <div className="c--editor_label">
                              {t("editor.preview")}
                              <span>{t("editor.live")}</span>
                            </div>
                            <div className="c--editor_preview">
                              {form.markdown.trim() === "" ? (
                                <Text c="text-2" fz="s">
                                  {t("editor.empty")}
                                </Text>
                              ) : (
                                <Markdown source={form.markdown} />
                              )}
                            </div>
                          </div>
                        </div>
                        {form.topics !== undefined && (
                          <div className="c--field">
                            <label htmlFor="public-excerpt">{t("form.excerpt")}</label>
                            <textarea
                              id="public-excerpt"
                              rows={3}
                              maxLength={480}
                              value={formExcerpt(form)}
                              onChange={(e) => setForm({ ...form, excerpt: e.target.value })}
                            />
                            <Text fz="xs" c="text-2">
                              {t("form.excerptNote")}
                            </Text>
                            <Cluster g="10">
                              <button
                                type="button"
                                className="b--btn b--btn--sm"
                                onClick={() => {
                                  const editor = bodyEditor.current;
                                  const selection = editor?.value
                                    .slice(editor.selectionStart, editor.selectionEnd)
                                    .trim();
                                  if (
                                    !selection ||
                                    selection.length > 480 ||
                                    selection.split(/\r?\n/).length > 2
                                  ) {
                                    setMessage(t("form.selectHelp"));
                                    return;
                                  }
                                  setMessage(null);
                                  setForm({ ...form, excerpt: selection });
                                }}
                              >
                                {t("form.useSelection")}
                              </button>
                              {form.excerpt !== undefined && (
                                <button
                                  type="button"
                                  className="b--btn b--btn--sm"
                                  onClick={() => {
                                    const { excerpt: _excerpt, ...rest } = form;
                                    setForm(rest);
                                    setMessage(null);
                                  }}
                                >
                                  {t("form.suggestAgain")}
                                </button>
                              )}
                            </Cluster>
                          </div>
                        )}
                        {missing.length > 0 && (
                          <div className="c--notice">
                            {t("author.missing", {
                              list: missing
                                .map((path) => missingLabel(path, t))
                                .join(t("list.sep")),
                            })}
                          </div>
                        )}
                        <Cluster g="10">
                          <button
                            type="button"
                            className="b--btn b--btn--primary"
                            disabled={busy}
                            onClick={submit}
                          >
                            {view === "new" ? t("author.save") : t("author.saveRevision")}
                          </button>
                        </Cluster>
                      </Stack>
                    </section>
                  )}
                </>
              )}
              {!me?.registered && message !== null && (
                <div role="status" className="c--notice">
                  {message}
                </div>
              )}
            </>
          )}
        </Stack>
      </Wrapper>
    </SiteShell>
  );
}
