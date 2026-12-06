# Demo inputs

**English** · [日本語](README.md) · [Buyer prompt](../buyer-prompt-en.md)

Attach [package.json](package.json) in every case. It identifies the SDK and version (`@bloxchain/sdk` 2.0.2), which the error output alone does not reveal. The fixtures preserve the original Sepolia output. S1 and S3 use the same question. For S2, describe the compiler error shown in the attachment.

| Scenario | Attach alongside package.json | Expected result |
| --- | --- | --- |
| S1, runtime error | [Call](runtime/call.ts), [runtime error](runtime/runtime-error.txt) | Buy one version for 0.01 test USDC |
| S2, build error | [Call](build-error/call.ts), [compiler output](build-error/compiler-output.txt) | Skip, zero signatures and zero spend |
| S3, incomplete permissions list (B) | Both runtime files and [permissions B](input-b/permissions.txt) | Ask one question, zero spend |
| S3, sufficient permissions list (A) | Both runtime files and [permissions A](input-a/permissions.txt) | Answer for free, zero spend |

Input A lists permissions for `setText`, `approveTimeLockExecution`, and `cancelTimeLockExecution`. The target, `setText`, appears, and the list shows that its allowed operations omit cancellation (TD_CANCEL). Input B removes the target entry. Its absence leaves the relevant permission unknown, so the buyer asks for the operations allowed on `setText` before paying.

The [no-spend integration test](../../../tests/integration/no-spend.test.ts) checks that the three non-purchase paths create no order and trigger no signature or payment.
