# テーブルレイアウト

Kinchan のテーブルの定義。[#45](https://github.com/KIS18-GDS-Team7/Kinchan/issues/45) の成果物。

- `table-layout.md`: テーブルレイアウト本体。**この文書が成果物**

ER 図 ([#44](https://github.com/KIS18-GDS-Team7/Kinchan/issues/44)) との役割分担は次のとおり。
ER 図は [#147](https://github.com/KIS18-GDS-Team7/Kinchan/pull/147) でレビュー中で、マージされると `docs/er/` に入る。

| | ER 図 | テーブルレイアウト |
| --- | --- | --- |
| テーブルと列 | ○ | ○ |
| 関連 (外部キー) | ○ | ○ |
| UNIQUE・EXCLUDE | ○ | ○ |
| 型・NULL・既定値 | 型と NULL だけ | ○ |
| CHECK 制約 | × | ○ |
| 外部キーを消そうとしたときの動き | × | ○ |
| 索引 | × | ○ |
| トリガー | × | ○ |

## 作り方

**この文書は手で書かない。** Django の model と、実際に作った PostgreSQL の両方から書き出している。
ER 図と同じ考え方による ([ADR-0034](../ADR/0034-sequence-diagram-rules.md))。

DB から読むのは、`RunSQL` で足した制約が model に出ないためである。
日本語名と「外部キーを消そうとしたときの動き」は DB に無いので、model から読む。

書き出すスクリプトは、backend の実装が始まったら `backend/` 側に置く。
それまでは、この文書を直したい場合も **model を直して書き出し直す。**

## 読み方の注意

- **既定値の「(アプリ)」** は Django が Python 側で入れる値である。DB の既定値ではない。
  SQL で直接 INSERT するときは値を渡す必要がある
- **生成列** (`shift.start_at`・`shift.end_at`) は DB が計算する。INSERT・UPDATE で値を渡さない
- **`user` テーブル** には Django の `AbstractUser` が持ち込む列がある。
  設計していない列 (`last_login` `is_superuser` `first_name` `last_name` `email` `is_staff`
  `is_active` `date_joined`) と、`user_groups`・`user_user_permissions` の 2 テーブルは載せていない
- **論理名** は [設計クラス図](../class/design-class-diagram-entity.puml) の属性名に合わせてある

## まだ決まっていないこと

| 決めること | 文書への影響 |
| --- | --- |
| 申請理由・却下理由・修正理由の文字数の上限 ([#100](https://github.com/KIS18-GDS-Team7/Kinchan/issues/100) の [8]) | いまは `text`。上限を決めるなら `varchar(N)` にする |
| 通知に既読の状態を持たせるか (#100 の [3]) | `notification` に列が 1 つ増える |
| 1 つの所属単位に勤怠管理者を複数置けるか (#100 の [4]) | `managed_unit` テーブルが要るかどうかが変わる |
| ユーザーごとに週の勤務時間の上限 (#100 の [7]) | `user` に列が 1 つ増える |
| 対象期間・受付期間を変更・削除できるようにするか (#100 の [6]) | `shift_preference_period` に列が増える |

索引は、UC に読む場面があるものだけ入れてある。実装が進んで読み方が決まったら足す。
