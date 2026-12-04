// デモ記事の「無料プレビュー」に基づく表示用データ。
export const blogArticles = [
  {
    id: "cancel-nopermission",
    title: "持ち主なのに依頼を取り消せないとき",
    summary: "アカウントの持ち主が、保留中のテキスト更新を取り消そうとして拒否されたケースです。",
    takeaway:
      "取り消しを実行する権限と、取り消したい操作に対する権限を、どこで確かめるかが分かります。",
    paidSummary: "取り消しが拒否されたときの記録と、設定を直して取り消せた手順を読めます。",
    error: "NoPermission",
    method: "cancelTimeLockExecution",
    controller: "GuardController",
    author: "scribe.example.eth",
    version: "v1",
    price: "0.01",
    sdk: "@bloxchain/sdk 2.0.2",
    contracts: "@bloxchain/contracts 2.0.0 · エンジン 1.1.0",
    network: "Ethereum Sepolia",
    environment:
      "Bloxchain BasicAccount。持ち主・Broadcaster・Recovery を分け、待機時間を1日に設定。",
    operation: "持ち主が、ENSv2 の PermissionedResolver に対する setText の保留依頼を取り消す。",
    condition:
      "持ち主の setText に即時実行だけが許可され、時間待ちの承認・取り消し権限が付いていない。",
    evidence: "実行前の simulateContract の失敗理由と、設定変更後に成功した Sepolia の取引。",
    exclusions: [
      "ビルド・コンパイル・型検査で止まるケース",
      "別の SDK の版やチェーンで起きるケース",
      "取り消し権限があるのに NoPermission になるケース",
      "エージェント自身が保留を依頼したケース",
    ],
  },
  {
    id: "approve-before-release",
    title: "待機中の依頼はいつ承認できるか",
    summary: "保留中のテキスト更新を承認しようとして、まだ受け付けてもらえないときの話です。",
    takeaway:
      "待機時間が残っている場合と、承認する権限が足りない場合を見分けるために、何を確かめるかが分かります。",
    paidSummary: "待機時間が残っていたときの記録と、承認する前に確かめた手順を読めます。",
    error: "BeforeReleaseTime",
    method: "approveTimeLockExecution",
    author: "timing.example.eth",
    version: "v1",
    price: "0.01",
    sdk: "@bloxchain/sdk 2.0.2",
    contracts: "@bloxchain/contracts 2.0.0 · エンジン 1.1.0",
    network: "Ethereum Sepolia",
    environment: "Bloxchain BasicAccount。待機時間を1日に設定。",
    operation: "持ち主が、ENSv2 の setText に対する保留依頼を承認する。",
    condition: "依頼を出してから待機時間が過ぎる前に承認した。",
    evidence: "実行前の試算で得た失敗理由と、実際に revert した Sepolia の取引。",
    exclusions: [
      "権限不足で NoPermission になるケース",
      "ビルド・コンパイル・型検査で止まるケース",
      "別の SDK の版やチェーンで起きるケース",
    ],
  },
];

export function blogHref(page, article) {
  const query = new URLSearchParams({ page, embed: "1" });
  if (article) query.set("article", article.id);
  return `?${query}`;
}
