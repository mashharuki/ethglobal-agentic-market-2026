# S1 の入力：実行時エラー（`NoPermission`）

デモの一回目（S1、買う）で、開発者が Claude Code に渡す相談の素材。**実行前に失敗する「ビルドエラー」ではなく、送信前の試算で出る実行時エラー**。二回目（S2、見送り）の入力は [`../../articles/build-error/`](../../articles/build-error/README.md)。

| ファイル | 中身 |
|---|---|
| `call.ts` | 失敗した呼び出しの関連コード（`cancelTimeLockExecution(txId, ...)`） |
| `runtime-error.txt` | その実行結果（`NoPermission` のエラー本文） |

出どころ：59 の実行ログ（Sepolia、アカウント `0xc5Ecf804…5014`、txId 13）。内容は [`../../articles/inputs/README.md`](../../articles/inputs/README.md) の「共通の添付」と同じで、添付しやすいようにファイルへ切り出したもの。値は書き換えていない。

## 質問文（実装計画で固定）

所有者で `cancelTimeLockExecution(txId)` を呼ぶと `NoPermission` になります。添付のコードと実行結果から、次に何を確認すればよいですか？　調査予算は0.01テストUSDCです

## 渡し方

1. [`../package.json`](../package.json)（依存の版が分かる）と、`call.ts` と `runtime-error.txt` を、Claude Code に添付する（または貼る）。権限の一覧は**添付しない**。
2. 上の質問文を送る。
3. 指示は [`../../buyer-prompt.md`](../../buyer-prompt.md) のとおり。

## 期待する抜き出しと判断

Claude Code が事実を次のように抜き出し、`assess_article` が `buy` を返す（実機の S1 の疎通と同じ）。

| 項目 | 値 |
|---|---|
| `errorKind` | `runtime` |
| `method` | `cancelTimeLockExecution` |
| `argumentShape` | `bigint`（`txId`） |
| `errorName` | `NoPermission` |
| `sdk` / `sdkVersion` | `@bloxchain/sdk` / `2.0.2` |
| `attachedPermissionInfo` | `not_applicable`（権限の一覧は添付していない） |

結果は `buy`。署名の前に、購入理由・未確認事項・価格（0.01 テスト USDC）が示される。

抜き出しが 5 回とも一致することは、実演の前に T050a（SC-009）で確かめる。
