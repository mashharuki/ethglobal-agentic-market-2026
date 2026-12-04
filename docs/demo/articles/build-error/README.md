# デモ2回目用のビルドエラー

実装計画の「同じ呼び出しを含むコードで実際に再現したビルドエラーとコンパイラ出力」。デモの2回目で、相談内容をこのビルドエラーに変えると、記事1は対象外（実行前の失敗）として見送る。

| ファイル | 中身 |
|---|---|
| `build-error.txt` | `npx tsc --noEmit 2>&1 \| tee build-error.txt` の出力（そのまま） |
| `build_error_demo.ts` | エラーを出したコード。**元のファイルは 59 のフォルダから削除済みなので、手順どおりのスニペットから再構成したもの。** 出力の位置（4行目34桁目＝第1引数）と一致する |

## 再現の条件

- 59 の `src/` に置いて `npx tsc --noEmit` を実行（TypeScript 5.9.3、`@bloxchain/sdk` 2.0.2、viem 2.58.8）
- 出力は1件だけ。他の型エラーは出ていない
- 原因：`cancelTimeLockExecution(txId: bigint, options)`（SDK の型定義）に、`number` の `19` を渡した

```
src/build_error_demo.ts(4,34): error TS2345: Argument of type 'number' is not assignable to parameter of type 'bigint'.
```

## 注意

- 実行前（型検査）の失敗なので、記事1の対象外（ビルド・コンパイル・型検査の失敗）に当たる。署名も支出も起きない
- 同じ呼び出し `cancelTimeLockExecution` を含むが、引数の型が違うだけで、権限の問題ではない
