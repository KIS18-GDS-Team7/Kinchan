# GitHub の通知を Actions から Discord の channel に転送する

## ステータス

決定。workflow を `pull_request_target` で動かす点は [ADR-0081](./0081-trigger-discord-notify-on-pull-request.md) で置き換え。通知を付けるかの判定には [ADR-0082](./0082-trust-accounts-in-discord-notify-map.md) で条件を追加

## 背景

- チームの連絡は Discord で行っている。メンバーの一部は Discord だけを読み、GitHub の通知 (メール、Web) を読まない (2026/12/04、PM の報告)。review request、assign、mention が相手に届かない。
- Discord の webhook URL の末尾に `/github` を付けると、GitHub の webhook をそのまま受けられる。この方式は event を channel に流すだけで、GitHub のアカウントと Discord のアカウントを対応づけられず、宛先への Discord の通知にならない。
- org は Free plan、repo は public の 1 つだけで、メンバーは 6 名、org Team は 4 つ ([ADR-0004](./0004-branch-strategy.md))。全員がこのリポジトリのブランチで作業する。
- public な repo では、org の外の人が issue と comment を作れる。event のタイトルと本文は信頼できない入力になる。
- GitHub のアカウントと Discord の user ID の対応を repo に置くと、public に公開され、履歴から消せない。
- org の webhook を外部の常駐サービスで受ける方式は、全 event を 1 か所で受けられ、fork からの PR でも欠けない。一方で、チームの repo の外に実行環境を持ち、その deploy と監視を続けることになる。Apps Script の Web App は request header を読めず、GitHub の署名 (`X-Hub-Signature-256`) を検証できない。
- Discord の bot から DM を送る方式は、bot の token と常駐、または bot のための別の実行環境が要る。role への mention は channel でしか使えない。
- 通知を取りこぼしても、同じ情報は GitHub に残る。納品 ([ADR-0042](./0042-deliver-main-and-pr-to-drive.md)) と違い、再送の仕組みは要らない。
- 自動化は、同じ内容を重ねて出さない方針にしている ([ADR-0027](./0027-automation-triggers-and-noise.md))。

## 決定

- GitHub Actions の workflow (`.github/workflows/discord-notify.yml`) が event ごとに宛先を決め、Discord の webhook で 1 つの channel に投稿する。外部の常駐サービスと bot は持たない。
- 宛先は 2 種類の対応で決める。GitHub のアカウント 1 つに Discord の user 1 つ、org Team 1 つに Discord の role 1 つを対応させ、投稿に user と role への mention を付ける。
- 通知する event と宛先は次のとおり。

  | event | 宛先 |
  |---|---|
  | PR の review request | 依頼されたアカウント、または依頼された Team の role |
  | PR・issue の assign | assign されたアカウント |
  | PR・issue の本文、コメント、レビュー、review comment にある `@<アカウント>` `@<org>/<team>` | mention されたアカウント、Team の role |
  | PR・issue へのコメント | PR・issue の作者 |
  | レビューの提出 (承認、修正依頼、コメント) | PR の作者 |
  | review comment への返信 | 返信先の comment の作者 |
  | PR の merge・close | PR の作者 |

- 操作した本人には通知しない。宛先が無い event は投稿しない。draft で開いた PR の本文の mention は、draft を解除したときに通知する。
- 同じ内容を重ねて通知しない。レビューに含まれる review comment は、PR の作者にはレビューの提出 1 回で通知する。bot が本文なしで付けた review comment は通知せず、bot の総評のコメントが作られたときに 1 回通知する。コード、引用、HTML comment の中の mention は扱わない。
- 対応表は Actions の repository variable `DISCORD_NOTIFY_MAP` に JSON で置き、repo には置かない。webhook URL は secret `DISCORD_WEBHOOK_URL` に置く。どちらも repository admin (PM) が設定する。workflow は Discord の ID と webhook URL を log に出さない。
- 対応表に無いアカウントや Team が宛先のときは、mention の代わりに名前を文字で投稿する。本文中の mention は、対応表にあるものだけを扱う。
- Discord の通知は `allowed_mentions` で宛先の user と role だけに限定する。タイトルと本文の抜粋は embed に入れ、markdown を無効化する。org のメンバー、collaborator、bot のいずれでもないアカウントが起こした event は、投稿するが Discord の通知は付けない。
- workflow は `pull_request_target` で動かし、PR のコードを checkout しない。script (`.github/scripts/discord-notify/`) は常に default branch のものを使う。
- 次は通知しない。
  - fork からの PR のレビューと review comment (secret が渡らないため)。
  - base ブランチにこの workflow が無い PR の review request、assign、merge・close。
  - コメントの更新。Claude Code Review は総評のコメントを作業の開始時に作り、完了時と再レビュー時には同じコメントを更新する ([ADR-0027](./0027-automation-triggers-and-noise.md))。通知は開始時の 1 回だけで、完了と再レビューは通知しない。
  - コメントの編集で足された mention、CI の失敗。
- 投稿に失敗したら workflow の job を失敗させる。再送はしない。
