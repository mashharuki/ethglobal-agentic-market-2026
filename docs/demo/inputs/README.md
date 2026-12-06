# デモの入力（S1・S2・S3）

[English](README-en.md) · **日本語** · [クイックスタート](../../quickstart.md)

デモで Claude Code に渡す相談の素材。実機（Sepolia）で得た出力をそのまま使い、値は書き換えていない。質問文は S1・S3 で同じ。S2 だけは、添付がコンパイラ出力なので `NoPermission` とは言わない（[`build-error/`](build-error/README.md)）。指示は [`../buyer-prompt.md`](../buyer-prompt.md)。

`package.json`（[`package.json`](package.json)）は、**4 つの場面すべてに添付する**。SDK の名前と版（`@bloxchain/sdk` 2.0.2）はエラーやコードの本文に出てこないため、AI は `package.json` から読む。

| 場面 | 入力 | 添付するもの | 期待する結果 |
|---|---|---|---|
| S1 買う | [`runtime/`](runtime/README.md) | `package.json`、`call.ts`、`runtime-error.txt` | `buy`（0.01 テスト USDC を払う） |
| S2 見送る | [`build-error/`](build-error/README.md) | `package.json`、`call.ts`、`compiler-output.txt` | `skip`（署名 0・支出 0） |
| S3 聞き返す（入力 B） | [`input-b/`](input-b/permissions.txt) | `package.json`、`runtime/` の 2 つ、`permissions.txt` | `ask_one`（質問は 1 つ、支出 0） |
| S3 無料で答える（入力 A） | [`input-a/`](input-a/permissions.txt) | `package.json`、`runtime/` の 2 つ、`permissions.txt` | `answer_free`（支出 0） |

## 入力 A・B

どちらも S1 と同じ実行時エラーとコード（`runtime/`）に、持ち主（OWNER_ROLE）の権限の一覧を添える。

- **入力 A（`input-a/permissions.txt`）**：関係する 3 つの権限。対象の `setText` の動作に取り消し（TD_CANCEL）が無いことが読み取れる。抜き出す事実の `attachedPermissionFunctions` は `["setText", "approveTimeLockExecution", "cancelTimeLockExecution"]`。対象の実行先（`setText`）が一覧にあるので、無料で答えられる。
- **入力 B（`input-b/permissions.txt`）**：A から対象（`setText`）だけを外したもの。他の権限は付いているが、対象が欠けている。`attachedPermissionFunctions` は `["approveTimeLockExecution", "cancelTimeLockExecution"]`。実行先（`setText`）が一覧にない。欠落を「権限なし」と断定せず、購入前に「対象の `setText` の動作の一覧を確認できますか？」と一問だけ聞く。

S3 の期待する判断は、実装計画と [`../articles/inputs/README.md`](../articles/inputs/README.md) に書かれたものと同じ。`pnpm check` の結合テスト（`tests/integration/no-spend.test.ts`）が、この 3 経路で署名 0・支出 0・注文なしを確かめている。

抜き出しが 5 回とも一致することは、実演の前に T050a（SC-009）で確かめる。
