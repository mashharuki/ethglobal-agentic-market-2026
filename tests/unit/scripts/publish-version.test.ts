import { describe, expect, it } from "vitest";
import { createMirrorClient, encodeVersionRecord } from "../../../packages/shared/src/index";
import {
  type PublishDeps,
  PublishPendingError,
  type PublishState,
  publishVersion,
  VersionConflictError,
} from "../../../scripts/lib/publish";

// Publishing a version to HCS must never record the same version twice, even when the CLI is
// stopped and run again (US3 AS5, T030a). Everything outside is a fake: the Mirror Node, the
// HCS submit, the API confirm call and the saved state.

const TOPIC = "0.0.1002";
const HASH = "a".repeat(64);
const INPUT = { articleId: "a1", version: 1, bodySha256: HASH };
const NOW = new Date("2026-12-05T10:00:00.000Z");

interface Ledger {
  messages: { sequence: number; message: string }[];
}

function harness(
  over: {
    state?: PublishState | null;
    ledger?: Ledger;
    now?: Date;
    visibleAfterSubmit?: boolean;
  } = {},
) {
  const ledger: Ledger = over.ledger ?? { messages: [] };
  let saved: PublishState | null = over.state ?? null;
  let submits = 0;
  const confirms: { topicId: string; sequence: number }[] = [];
  let confirmResult: Awaited<ReturnType<PublishDeps["confirm"]>> = { ok: true };
  let sleeps = 0;

  const mirrorFetch: typeof fetch = async (input) => {
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
    if (!url.pathname.startsWith(`/api/v1/topics/${TOPIC}/messages`))
      return new Response("{}", { status: 404 });
    const newestFirst = [...ledger.messages].sort((a, b) => b.sequence - a.sequence);
    return new Response(
      JSON.stringify({
        messages: newestFirst.map((m) => ({
          message: btoa(m.message),
          consensus_timestamp: `1796400000.${String(m.sequence).padStart(9, "0")}`,
          sequence_number: m.sequence,
          topic_id: TOPIC,
        })),
        links: { next: null },
      }),
    );
  };

  const deps: PublishDeps = {
    mirror: createMirrorClient("http://mirror.stub", mirrorFetch),
    topicId: TOPIC,
    submit: async (message) => {
      submits += 1;
      if (over.visibleAfterSubmit !== false) {
        ledger.messages.push({ sequence: ledger.messages.length + 1, message });
      }
      return { submitTxId: `0.0.7777-${1796400000 + submits}-000000001` };
    },
    confirm: async (ref) => {
      confirms.push(ref);
      return confirmResult;
    },
    state: {
      load: async () => saved,
      save: async (s) => {
        saved = s;
      },
    },
    now: () => over.now ?? NOW,
    sleep: async () => {
      sleeps += 1;
    },
    pollAttempts: 3,
    pollIntervalMs: 1,
  };
  return {
    deps,
    ledger,
    saved: () => saved,
    submits: () => submits,
    confirms,
    sleeps: () => sleeps,
    failConfirm: (result: typeof confirmResult) => {
      confirmResult = result;
    },
  };
}

describe("publishVersion", () => {
  it("records the version once, then asks the API to confirm it", async () => {
    const h = harness();
    const result = await publishVersion(h.deps, INPUT);
    expect(h.submits()).toBe(1);
    expect(h.ledger.messages.map((m) => m.message)).toEqual([encodeVersionRecord(INPUT)]);
    expect(h.confirms).toEqual([{ topicId: TOPIC, sequence: 1 }]);
    expect(result).toMatchObject({ sequence: 1, how: "submitted" });
  });

  it("saves the submit transaction id right away, before anything can go wrong afterwards", async () => {
    const h = harness({ visibleAfterSubmit: false });
    await expect(publishVersion(h.deps, INPUT)).rejects.toBeInstanceOf(PublishPendingError);
    expect(h.saved()).toMatchObject({ articleId: "a1", version: 1 });
    expect(h.saved()?.submitTxId).toMatch(/^0\.0\.7777-/);
  });

  it("does not submit again when the record is already on the ledger (stopped before confirming)", async () => {
    const h = harness({
      ledger: { messages: [{ sequence: 4, message: encodeVersionRecord(INPUT) }] },
    });
    const result = await publishVersion(h.deps, INPUT);
    expect(h.submits()).toBe(0);
    expect(h.confirms).toEqual([{ topicId: TOPIC, sequence: 4 }]);
    expect(result).toMatchObject({ sequence: 4, how: "found_on_ledger" });
  });

  it("waits instead of submitting again while a recent submit has not shown up yet", async () => {
    const state: PublishState = {
      articleId: "a1",
      version: 1,
      submitTxId: "0.0.7777-1796399990-000000001",
      submittedAt: "2026-12-05T09:59:30.000Z",
    };
    const h = harness({ state });
    await expect(publishVersion(h.deps, INPUT)).rejects.toBeInstanceOf(PublishPendingError);
    expect(h.submits()).toBe(0);
    expect(h.sleeps()).toBeGreaterThan(0);
  });

  it("submits again only once the earlier transaction can no longer be accepted", async () => {
    const state: PublishState = {
      articleId: "a1",
      version: 1,
      submitTxId: "0.0.7777-1796399000-000000001",
      submittedAt: "2026-12-05T09:40:00.000Z",
    };
    const h = harness({ state });
    const result = await publishVersion(h.deps, INPUT);
    expect(h.submits()).toBe(1);
    expect(result.how).toBe("submitted");
  });

  it("ignores records of other versions and other articles", async () => {
    const h = harness({
      ledger: {
        messages: [
          { sequence: 1, message: encodeVersionRecord({ ...INPUT, version: 2 }) },
          { sequence: 2, message: encodeVersionRecord({ ...INPUT, articleId: "a2" }) },
          { sequence: 3, message: "not a record" },
        ],
      },
    });
    await publishVersion(h.deps, INPUT);
    expect(h.submits()).toBe(1);
  });

  it("refuses to record a second, different body for a version that is already recorded", async () => {
    const h = harness({
      ledger: {
        messages: [
          { sequence: 1, message: encodeVersionRecord({ ...INPUT, bodySha256: "b".repeat(64) }) },
        ],
      },
    });
    await expect(publishVersion(h.deps, INPUT)).rejects.toBeInstanceOf(VersionConflictError);
    expect(h.submits()).toBe(0);
    expect(h.confirms).toEqual([]);
  });

  it("reports when the API does not accept the record, and a rerun does not record it again", async () => {
    const h = harness();
    h.failConfirm({ ok: false, status: 409, reason: "stored_body_mismatch" });
    await expect(publishVersion(h.deps, INPUT)).rejects.toThrow(/stored_body_mismatch/);
    h.failConfirm({ ok: true });
    await publishVersion(h.deps, INPUT);
    expect(h.submits()).toBe(1);
    expect(h.ledger.messages).toHaveLength(1);
  });
});
