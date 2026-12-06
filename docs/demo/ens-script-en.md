# FetchDog · ENS demo

[日本語](ens-script-ja.md) · [Recording notes](recording-script.md#収録キューと貼り付け用プロンプト)

**Target cut 3:30.** Open on the live app. Read only the **Say** column. Use the name and account from the actual take throughout.

Pacing estimate: 174 spoken words. At 75 words per minute, allow 139 seconds of speech. The remaining time is for pauses and screen actions.

| Time | Show | Say |
| --- | --- | --- |
| 0:00–0:20 | Open Verify author in the live app. Type the author’s name. | My AI wants to buy a post. All I give it is the author’s name. How does it know where to send the money? |
| 0:20–0:48 | Show the author claiming that name. Open the issued subname in the Sepolia ENS explorer. | The author signs in and picks a name under FetchDog dot E T H. Here’s the new name on the test network. |
| 0:48–1:20 | Switch back to Verify author. Resolve the name. Highlight the seller endpoint, Hedera payee, and test USDC record one at a time. | The name gives my AI three things. Where to ask for the post. Which wallet to pay. And which token the author takes. |
| 1:20–1:52 | Show the ENS-to-registry and registry-to-ENS checks, then the wallet match. Hold on the matching account. | The name points to the seller’s ID. The ID points back to the same name. The wallet on that record matches the wallet that will get paid. |
| 1:52–2:25 | Show the recorded stale-payee test from the run log. Label it “Recorded test · stale payee”. Highlight the mismatch and zero signatures. | What if the wallets don’t match? In this test we changed the address read from ENS. The check failed. The buyer stopped before it signed. |
| 2:25–3:00 | Return to the matching name. Show the successful purchase, then its USDC transfer in HashScan. Reuse the Finalist receipt if it is the same author and version. | Here the records match. The reader buys the post. This is the transfer on Hedera. The wallet that got paid is the one we found through ENS. |
| 3:00–3:30 | [ENS discovery diagram](../images/diagram/ens-discovery-en.png). Follow name → seller → wallet. End on the live app with Verify author visible. | You can try the name check yourself. Open FetchDog and choose Verify author. Start with one name, and follow it all the way to the wallet. |
