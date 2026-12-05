import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { expect, it, vi } from "vitest";
import {
  type FeeSponsor,
  resumeFeeGrants,
  sponsorRegistration,
} from "../../apps/api/src/authors/fee-sponsor";
import { authorFeeConsent } from "../../packages/shared/src/index";
import { createFakeD1 } from "../unit/api/d1-fake";

async function request(
  db: D1Database,
  author: string,
  wallet = privateKeyToAccount(generatePrivateKey()),
) {
  const label = "writer-" + author;
  await db
    .prepare("INSERT INTO author_name_holds VALUES(?,?,unixepoch()+900)")
    .bind(author, label + ".fetchdog.eth")
    .run();
  return {
    label,
    wallet: wallet.address,
    signature: await wallet.signMessage({
      message: authorFeeConsent(author, label + ".fetchdog.eth", wallet.address),
    }),
  };
}
function setup() {
  let nonce = 0;
  const prepare = vi.fn<FeeSponsor["prepare"]>(async (wallet) => ({
    raw: "0x1234",
    nonce: nonce++,
    signer: wallet,
  }));
  const submit = vi.fn<FeeSponsor["submit"]>(async () => "confirmed");
  return { db: createFakeD1(), sponsor: { prepare, submit } };
}
it("requires an active reservation and matching wallet signature; resumes the persisted grant after a lost response", async () => {
  const { db, sponsor } = setup();
  const wallet = privateKeyToAccount(generatePrivateKey());
  const r = await request(db, "one", wallet);
  const issue = () => sponsorRegistration(db, sponsor, "one", r);
  expect((await sponsorRegistration(db, sponsor, "x", r)).code).toBe(409);
  expect(
    (
      await sponsorRegistration(db, sponsor, "one", {
        ...r,
        wallet: privateKeyToAccount(generatePrivateKey()).address,
      })
    ).code,
  ).toBe(422);
  expect(sponsor.prepare).not.toHaveBeenCalled();
  sponsor.submit.mockRejectedValueOnce(Error("lost response"));
  expect((await issue()).code).toBe(503);
  await resumeFeeGrants(db, sponsor);
  expect((await issue()).code).toBe(200);
  expect(sponsor.prepare).toHaveBeenCalledTimes(1);
  expect(sponsor.submit.mock.calls).toEqual([["0x1234"], ["0x1234"]]);
  const replay = await request(db, "two", wallet);
  expect((await sponsorRegistration(db, sponsor, "two", replay)).code).toBe(503);
  expect(sponsor.submit).toHaveBeenCalledTimes(2);
});
it("caps persisted grants across authors and never broadcasts an over-budget transfer", async () => {
  const { db, sponsor } = setup();
  for (let i = 0; i < 11; i++) {
    const author = String(i);
    const r = await request(db, author);
    expect((await sponsorRegistration(db, sponsor, author, r)).code).toBe(i === 10 ? 503 : 200);
  }
  expect(sponsor.submit).toHaveBeenCalledTimes(10);
  await db.prepare("UPDATE author_fee_grants SET created_at=unixepoch()-86401").run();
  const last = await request(db, "next");
  expect((await sponsorRegistration(db, sponsor, "next", last)).code).toBe(200);
});
