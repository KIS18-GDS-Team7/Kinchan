# Discord への通知で、対応表にあるアカウントが書いた本文の event も信頼する

## ステータス

決定

## 背景

- [ADR-0080](./0080-forward-github-notifications-to-discord.md) は、org のメンバー、collaborator、bot のいずれでもないアカウントが起こした event は、投稿するが Discord の通知は付けないと決めた。script は、PR、issue、コメント、レビューの `author_association` が `OWNER` `MEMBER` `COLLABORATOR` のいずれかで判定している。
- この org のメンバーは全員、org の所属を公開していない (2026/12/16 時点)。所属を公開していないメンバーが作者の PR は、`author_association` が `MEMBER` にならず `CONTRIBUTOR` などになる。#161 で CODEOWNERS が platform チームに出した review request は、PR の作者の操作として判定され、role への通知が付かなかった。同じ日のコメントの event では `MEMBER` になり、通知が付いた。
- 所属の公開は、メンバーがそれぞれ自分で設定する。新しく加わるメンバーにも同じ設定を求め続けることになる。
- 対応表 (`DISCORD_NOTIFY_MAP`) は repository admin (PM) だけが変えられ、チームのメンバーの GitHub のアカウントを載せている。

## 決定

- PR、issue、コメント、レビューの作者が対応表の `users` にあれば、`author_association` に関わらず Discord の通知を付ける。ADR-0080 の判定に、この条件を加える。
- 判定に使うのは本文の作者で、event を起こしたアカウントではない。対応表にあるメンバーが、対応表に無いアカウントの PR の draft を解除しても、その PR の本文の mention には通知を付けない。
- `author_association` による判定と bot の扱いは、ADR-0080 のまま変えない。
- メンバーを対応表に載せることを、そのメンバーの操作で通知を付ける条件として扱う。対応表に無いメンバーの操作は、org の所属を公開していなければ、通知を付けずに投稿する。
