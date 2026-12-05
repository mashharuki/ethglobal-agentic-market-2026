import { Flex, Stack, Text } from "lism-css/react";
import { useEffect, useState } from "react";
import { config } from "../config.ts";
import { useI18n } from "../i18n/I18n.tsx";
import { vars } from "../ui/parts.tsx";
import { formatUsdc } from "./receipt.ts";

// The versions of one article, newest first, each with its price, the hash of its body and the HCS
// record that fixes it. A version a buyer already paid for stays theirs when a newer version is
// published: they can get it again without paying (redeem_article, with the transaction id on their
// receipt). The page never holds a buyer's key, so redeeming happens in the buyer's own tool.

interface VersionPreview {
  version: number;
  priceAtomic: string;
  bodySha256: string;
  hcs: { topicId: string; sequence: number };
}

const HASHSCAN = "https://hashscan.io/testnet/topic";

export function VersionHistory({ articleId, current }: { articleId: string; current: number }) {
  const { t, rich } = useI18n();
  const [versions, setVersions] = useState<VersionPreview[] | null>(null);

  useEffect(() => {
    fetch(`${config.apiBaseUrl}/api/articles/${encodeURIComponent(articleId)}/versions?format=all`)
      .then((r) => (r.ok ? (r.json() as Promise<VersionPreview[]>) : []))
      .then(setVersions)
      .catch(() => setVersions([]));
  }, [articleId]);

  if (versions === null || versions.length < 2) return null;
  return (
    <Stack as="section" aria-labelledby="versions-title" g="25">
      <div className="c--sectionHead">
        <h2 id="versions-title">{t("ver.title")}</h2>
      </div>
      <Text c="text-2" fz="s">
        {rich("ver.lead")}
      </Text>
      <ol className="c--timeline">
        {versions.map((v, i) => (
          <li
            key={v.version}
            className={`c--timeline_item${v.version === current ? " c--timeline_item--now" : ""}`}
            style={vars({ "--i": i })}
          >
            <div className="b--card" style={{ padding: "var(--s20) var(--s25)" }}>
              <Stack g="10">
                <Flex g="15" ai="center" jc="between" fxw="wrap">
                  <Flex g="10" ai="center">
                    <a href={`?article=${encodeURIComponent(articleId)}&version=${v.version}`}>
                      <strong>{t("common.version", { v: v.version })}</strong>
                    </a>
                    {v.version === current && (
                      <span className="b--chip b--chip--ok">{t("ver.now")}</span>
                    )}
                  </Flex>
                  <Flex g="10" ai="center">
                    <span className="c--price">{formatUsdc(v.priceAtomic)} USDC</span>
                    <a
                      className="b--chip b--chip--ens"
                      href={`${HASHSCAN}/${v.hcs.topicId}`}
                      target="_blank"
                      rel="noreferrer noopener"
                    >
                      HCS #{v.hcs.sequence} ↗
                    </a>
                  </Flex>
                </Flex>
                <code>{v.bodySha256}</code>
              </Stack>
            </div>
          </li>
        ))}
      </ol>
    </Stack>
  );
}
