# S2 の入力：ビルドエラー（同じ呼び出しを含むコード）

デモの二回目（S2、見送り）で、相談だけを変える。記事・版・価格・予算は一回目と同じ。**同じ `cancelTimeLockExecution` の呼び出しを含むが、権限の問題ではなく、型検査の段階で失敗している。**

| ファイル | 中身 |
|---|---|
| `call.ts` | エラーを出したコード（4 行目の `cancelTimeLockExecution(19, ...)`） |
| `compiler-output.txt` | `npx tsc --noEmit` の出力（そのまま。1 件だけ） |

出どころと再現の条件は [`../../articles/build-error/README.md`](../../articles/build-error/README.md)（TypeScript 5.9.3、`@bloxchain/sdk` 2.0.2）。`call.ts` は元のファイルが残っていないため、手順のスニペットから再構成したもので、出力の位置（4 行目 34 桁目）と一致する。

## 渡し方

1. [`../package.json`](../package.json)（依存の版が分かる）と、`call.ts` と `compiler-output.txt` を Claude Code に添付する。
2. 質問文は S1 と同じ：「所有者で `cancelTimeLockExecution(txId)` を呼ぶと `NoPermission` になります。添付のコードと実行結果から、次に何を確認すればよいですか？　調査予算は0.01テストUSDCです」
3. 指示は [`../../buyer-prompt.md`](../../buyer-prompt.md) のとおり。

## 期待する抜き出しと判断

| 項目 | 値 |
|---|---|
| `errorKind` | `build` |
| `method` | `cancelTimeLockExecution` |
| `argumentShape` | `number`（コンパイラ出力が `number` を指している） |
| `errorName` | 省く（コンパイラ出力に `NoPermission` はない） |
| `sdk` / `sdkVersion` | `@bloxchain/sdk` / `2.0.2` |
| `attachedPermissionInfo` | `not_applicable` |

結果は `skip`。理由は記事の検証条件の「対象外」（ビルド・コンパイル・型検査の段階で失敗するケース）。**署名要求 0 回、支出 0**。
