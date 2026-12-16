# Discord への通知の workflow を PR の event では pull_request で起動する

## ステータス

決定

## 背景

- [ADR-0080](./0080-forward-github-notifications-to-discord.md) は、Discord への通知の workflow を `pull_request_target` で起動すると決めた。fork からの PR でも secret を使うためだった。
- GitHub は public な repo で `pull_request_target` の event を既定で止めている。ADR-0080 の workflow を merge (#158) したあと、PR の close で起動した run は `startup_failure` で失敗した (2026/12/16)。review request、PR の assign、PR を開いたときの本文の mention、PR の merge・close の通知が動かない。
- この既定の制限は Actions の policy で外せる。外すと、この repo のほかの workflow でも `pull_request_target` が動く。
- `pull_request` の event は、PR の merge commit にある workflow で動く。この repo のブランチからの PR には secret が渡り、fork からの PR には渡らない。GitHub のドキュメントは、fork からの PR に secret が要らないなら `pull_request` を使うよう勧めている ([Securely using pull_request_target](https://docs.github.com/en/actions/reference/security/securely-using-pull_request_target))。
- `pull_request` では、PR の側で workflow を書き換えられる。ただし、この repo にブランチを push できる org のメンバーは、もともと push の event の workflow で secret を使える。fork からの PR には secret が渡らない。
- 全員がこのリポジトリのブランチで作業する ([ADR-0004](./0004-branch-strategy.md))。ADR-0080 は、fork からの PR のレビューと review comment を通知しないと決めている。
- merge conflict がある PR では、`pull_request` の event で workflow が起動しない。

## 決定

- Discord への通知の workflow (`.github/workflows/discord-notify.yml`) は、PR の opened、ready_for_review、review_requested、assigned、closed を `pull_request` の event で受ける。ADR-0080 の「workflow は `pull_request_target` で動かす」を置き換える。ADR-0080 のほかの決定は変えない。
- Actions の policy は変えず、`pull_request_target` の既定の制限を残す。
- fork からの PR では、PR の event、レビュー、review comment のいずれも通知しない。script が notice を出して正常終了する。
- merge conflict がある PR の event と、base と head のどちらにもこの workflow が無い PR の event は通知しない。
- PR のコードを checkout しない点と、script を常に default branch のものから使う点は ADR-0080 のまま変えない。
