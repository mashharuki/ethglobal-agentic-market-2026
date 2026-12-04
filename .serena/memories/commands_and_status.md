# コマンドと実装の現状（2026-12-04 時点）

動作確認済みのコマンドは無い。以下は package.json にあるもの。確かめたら「未確認」を外す。

| 場所 | スクリプト | 状態 |
|---|---|---|
| root | `test`（プレースホルダでエラー終了） | 未整備 |
| apps/web | `dev`=vite, `build`=tsc -b && vite build, `lint`=oxlint | 未確認（tasks T003 で Biome に統一予定） |
| apps/api, apps/seller-mcp | `dev`=wrangler dev | 未確認 |
| apps/buyer-mcp | なし | - |
| packages/* | `test` はプレースホルダ | - |

- ルートに typecheck / lint / knip / jscpd / check などのゲートはまだ無い。tasks.md T002 で追加予定（⚠️依存: 承認が必要）。
- 品質ゲート（constitution III）は 9 項目。通るまで「完了」と言わない。
- 実装コードは各 src/index.ts などの雛形のみ。ビジネスロジックは未実装。
- .serena/ と .codegraph/ は未コミット（git status で ?? 表示）。
