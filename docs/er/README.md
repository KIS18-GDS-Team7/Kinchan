# ER 図

Kinchan のテーブルとその関連を表した図。[#44](https://github.com/KIS18-GDS-Team7/Kinchan/issues/44) の成果物。
[詳細クラス図](../class/design-class-diagram-entity.puml) のエンティティを DB のテーブルに落としたものである。17 テーブル / 95 列 / 28 関連。

- `er-diagram.puml`: 図の定義。model から書き出したもので、**手で編集しない**
- `er-diagram.png` `er-diagram.svg`: CI が書き出した図 ([#138](https://github.com/KIS18-GDS-Team7/Kinchan/pull/138))。手で編集しない

PlantUML で書くのは [ADR-0046](../ADR/0046-render-plantuml-in-ci.md)、DBMS が PostgreSQL なのは [ADR-0047](../ADR/0047-use-postgresql.md) による。

担当: @Luka-Jr2

## 読み方

| 書き方 | 意味 |
| --- | --- |
| `*` | NOT NULL |
| `[0..1]` | NULL 可 |
| `<<PK>>` `<<FK>>` `<<生成列>>` | 主キー / 外部キー / 生成列 |
| `\|\|` | 1 つ |
| `o{` | 0 以上 |
| `o\|` | 0 か 1 |
| 茶色の区画 | 設計上の決まりとしての `EXCLUDE` 制約・UNIQUE 制約 |

灰色の文字は日本語名である。詳細クラス図と同じ書き方に揃えてある。

1 対 1 の関連でも `||--||` とは書かない。すべての親に子があるとは限らないためである
(たとえば、すべてのユーザーがマスタ管理者であるわけではない)。

## 直し方

**図は手で描かない。** Django の model から書き出している。
シーケンス図を定義から書き出しているのと同じ考え方による ([ADR-0034](../ADR/0034-sequence-diagram-rules.md))。

書き出すスクリプトは、backend の実装が始まる 12/16 に `backend/` 側へ置く。
それまでスクリプトはリポジトリに無く、ADR-0034 の「生成元をリポジトリに置き」を満たしていない。
それでも **`.puml` を手で編集しない。** 図を直したいときは model を直して書き出し直す。
担当 (@Luka-Jr2) に言えば書き出し直す。テーブルレイアウト ([#45](https://github.com/KIS18-GDS-Team7/Kinchan/issues/45)) と同じ運用である。

`.puml` を変更して PR を出すと、CI が PNG と SVG を書き出して PR のブランチにコミットする。
**画像は手で書き出して入れない。** PR に入れるのは `.puml` だけである。

## 図に出していないもの

テーブルレイアウト ([#45](https://github.com/KIS18-GDS-Team7/Kinchan/issues/45)) で扱う。

- CHECK 制約 (処理状態の値、理由が空でないこと、開始と終了が違うことなど)
- 外部キーを消そうとしたときの動き
- 性能のための索引
- **複合外部キー** (申請・履歴の対象が、親と同じ従業員・同じ対象日であることの検査)。
  関連そのものは 1 列の外部キーとして図に出ているが、この追加の検査は出していない
- **トリガー** (履歴の行を直接 DELETE できないようにするもの)
- 上の複合外部キーが参照するための UNIQUE 制約 3 つ。
  PostgreSQL が参照先に UNIQUE を要求するためのもので、設計上の決まりではない

## Django が足す列

`user` は Django の `AbstractUser` を継承するため、設計していない列が付く
(`last_login` `is_superuser` `first_name` `last_name` `email` `is_staff` `is_active` `date_joined`)。
`user_groups` と `user_user_permissions` の 2 テーブルも同じ理由で付く。どちらも図には出していない。

`password` は詳細クラス図にある列なので残してある (UC-301)。
