import { authorFeeConsent, authorLabel, registrationConsent } from "@fetchdog/shared";
import { useWallets } from "@privy-io/react-auth";
import { useEffect, useRef, useState } from "react";
import { type Address, type Hex, toHex } from "viem";
import { useI18n } from "../i18n/I18n.tsx";
import { PendingStatus } from "../ui/parts.tsx";
import { registerAgent } from "./register-agent.ts";

type Props = {
  author: string;
  call: (path: string, init?: RequestInit) => Promise<Response>;
  reload: () => Promise<void>;
};
const path = "/api/me/registration";
export function RegisterName({ author, call, reload }: Props) {
  const { t } = useI18n();
  const { wallets } = useWallets();
  const wallet = wallets.find((w) => w.walletClientType === "privy");
  const [label, setLabel] = useState(() => localStorage.getItem("fetchdog-name:" + author) ?? "");
  const [stage, setStage] = useState("loading");
  const [error, setError] = useState("");
  const [funding, setFunding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [attempt, retry] = useState(0);
  const active = useRef(false);
  useEffect(() => {
    if (attempt > 0) setError("");
    let current = true;
    let timer: ReturnType<typeof setTimeout>;
    async function synchronize(advance = false) {
      try {
        const response = await call(
          path,
          advance ? { method: "POST", body: JSON.stringify({ action: "advance" }) } : {},
        );
        const data = await response.json();
        if (!current) return;
        if (!response.ok) {
          setError(data.error ?? "failed");
          setStage("retry");
          return;
        }
        setStage(data.stage);
        if (data.name) setLabel(data.name.split(".")[0]);
        if (data.stage === "ready") {
          localStorage.removeItem("fetchdog-name:" + author);
          await reload();
          return;
        }
        if (data.stage !== "new") timer = setTimeout(() => void synchronize(true), 3500);
      } catch {
        if (current) {
          setError("failed");
          setStage("retry");
        }
      }
    }
    void synchronize();
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [attempt, call, reload, author]);
  async function register() {
    const parsed = authorLabel.safeParse(label);
    if (!parsed.success || !wallet || active.current) return;
    active.current = true;
    setBusy(true);
    setError("");
    try {
      const available = await call(path, {
        method: "POST",
        body: JSON.stringify({ action: "reserve", label: parsed.data }),
      });
      if (!available.ok)
        throw Error(available.status === 409 ? "name_taken" : "issuer_unavailable");
      const current = await available.json();
      if (current.stage !== "held") {
        retry((n) => n + 1);
        return;
      }
      const provider = await wallet.getEthereumProvider();
      localStorage.setItem("fetchdog-name:" + author, parsed.data);
      const id = await navigator.locks.request("fetchdog-agent:" + author, () =>
        registerAgent(
          author,
          parsed.data + ".fetchdog.eth",
          wallet.address as Address,
          async (hash) => {
            return (await provider.request({ method: "secp256k1_sign", params: [hash] })) as Hex;
          },
          async () => {
            setFunding(true);
            const walletAddress = wallet.address;
            const signature = await provider.request({
              method: "personal_sign",
              params: [
                toHex(authorFeeConsent(author, parsed.data + ".fetchdog.eth", walletAddress)),
                walletAddress,
              ],
            });
            const body = JSON.stringify({
              action: "sponsor",
              label: parsed.data,
              wallet: walletAddress,
              signature,
            });
            for (let poll = 0; poll < 20; poll++) {
              const result = await call(path, { method: "POST", body });
              if (result.status === 200) {
                setFunding(false);
                return;
              }
              if (result.status !== 202) throw Error("sponsor_unavailable");
              await new Promise((resolve) => setTimeout(resolve, 2000));
            }
            throw Error("sponsor_unavailable");
          },
        ),
      );
      const signature = await provider.request({
        method: "personal_sign",
        params: [
          toHex(registrationConsent(author, parsed.data + ".fetchdog.eth", id)),
          wallet.address,
        ],
      });
      const response = await call(path, {
        method: "POST",
        body: JSON.stringify({ label: parsed.data, agentId: id, signature }),
      });
      if (!response.ok) throw Error((await response.json()).error);
      retry((n) => n + 1);
    } catch (e) {
      setError(
        e instanceof Error &&
          ["name_taken", "issuer_unavailable", "identity_mismatch", "sponsor_unavailable"].includes(
            e.message,
          )
          ? e.message
          : "failed",
      );
    } finally {
      setFunding(false);
      active.current = false;
      setBusy(false);
    }
  }
  return (
    <section className="c--field" aria-label={t("register.title")}>
      <h2>{t("register.title")}</h2>
      {stage === "new" && (
        <>
          <label htmlFor="seller-label">{t("register.label")}</label>
          <div>
            <input
              id="seller-label"
              maxLength={40}
              autoComplete="off"
              disabled={busy}
              value={label}
              onChange={(e) => setLabel(e.target.value.toLowerCase())}
            />{" "}
            <strong>.fetchdog.eth</strong>
          </div>
          <small>{t("register.note")}</small>
          {wallet && <code>{wallet.address}</code>}
          <button
            type="button"
            className="b--btn b--btn--primary"
            disabled={busy || !wallet || !authorLabel.safeParse(label).success}
            onClick={() => void register()}
          >
            {t("register.submit")}
          </button>
          <PendingStatus
            message={
              busy
                ? t(funding ? "register.funding" : "register.signing")
                : wallet
                  ? ""
                  : t("register.wallet")
            }
          />
        </>
      )}
      {stage === "retry" && (
        <button
          type="button"
          className="b--btn"
          onClick={() => {
            setError("");
            retry((n) => n + 1);
          }}
        >
          {t("register.retry")}
        </button>
      )}
      {stage !== "new" && stage !== "retry" && (
        <PendingStatus
          message={t("register.progress", {
            name: label ? label + ".fetchdog.eth" : "…",
            step: t(
              stage === "resolver"
                ? "register.resolver"
                : stage === "name"
                  ? "register.name"
                  : stage === "records"
                    ? "register.records"
                    : stage === "verify"
                      ? "register.verify"
                      : "register.loading",
            ),
          })}
        />
      )}
      {error && (
        <p role="alert">
          {t(
            error === "sponsor_unavailable"
              ? "register.sponsorRetry"
              : error === "name_taken"
                ? "register.taken"
                : error === "issuer_unavailable"
                  ? "register.off"
                  : error === "identity_mismatch"
                    ? "register.sync"
                    : "register.failed",
          )}
        </p>
      )}
    </section>
  );
}
