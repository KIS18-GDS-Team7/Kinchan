# テーブルレイアウト

Kinchan のテーブルの定義。[#45](https://github.com/KIS18-GDS-Team7/Kinchan/issues/45) の成果物。

- `table-layout.md`: テーブルレイアウト本体。**この文書が成果物**

ER 図 ([#44](https://github.com/KIS18-GDS-Team7/Kinchan/issues/44)) との役割分担は次のとおり。
ER 図は [`docs/er/`](../er/README.md) にある ([#147](https://github.com/KIS18-GDS-Team7/Kinchan/pull/147))。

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

## 直し方

**この文書が定義である。** 直すときはこの文書を直す。

設計の成果物なので、コードから書き出したものをそのまま成果物にはしない。
実装が始まったら、実際の `backend/` のコードから CI で別途書き出す形にする。

## 確かめ方

書いた内容が実装できるかは、Django と PostgreSQL 17 に実際に作って確かめてある。
その過程で、拒否されるべき 9 件のうち 6 件が通ることが分かったので、複合外部キーと履歴の削除を禁じるトリガーを足して塞いだ。
その後のレビュー ([#150](https://github.com/KIS18-GDS-Team7/Kinchan/pull/150)) で、ユーザーID の字種と長さが UC-101 備考1 と合っていないこと、
「下書き」と送信日時の対応が片方向であることが見つかったので、CHECK を直して確かめる件数を足した。
所属単位の削除 ([#154](https://github.com/KIS18-GDS-Team7/Kinchan/pull/154)) で足した列・テーブル・制約も、同じ方法で確かめた。
拒否されるべき操作 10 件と、通るべき操作 9 件を試し、どれも期待どおりだった。
確かめに使った model と DB はリポジトリに入れていない。設計の成果物ではないためである。

## 読み方の注意

- **代理キー (`id`) を置かないテーブルがある。** 親と 1 対 1 のテーブル
  (`master_data_manager`・`attendance_manager`・`shift_deletion_history`) は親の主キーを、
  属性を持たない中間表 (`managed_unit`) は構成する外部キーの複合主キーを、
  所属単位の参照履歴 (`organization_unit_reference_history`) は所属単位と参照種類の複合主キーを、それぞれ主キーにしている。
  「キー」の欄では `PK / FK→親` で示す。条件は [ADR-0070](../ADR/0070-primary-key-without-surrogate.md) と
  [ADR-0073](../ADR/0073-organization-unit-reference-history.md) に書いてある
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
| 所属を変更した後の、既存のシフトと「未処理」のシフト希望の扱い ([UC-308](../usecase/UC-308.md) 備考7) | `shift`・`shift_preference` に所属単位の列が要るかどうかが変わる |
| 所属単位の名称の文字数の上限 (UC-108 に定義が無い) | いまは `text`。上限を決めるなら `varchar(N)` にする |
| 日付と時刻を扱うタイムゾーン ([ADR-0072](https://github.com/KIS18-GDS-Team7/Kinchan/pull/152) がレビュー中) | マージされれば決まる。いまは ADR-0072 に合わせ、生成列の式にタイムゾーンを書いている |

索引は、UC に読む場面があるものだけ入れてある。実装が進んで読み方が決まったら足す。
