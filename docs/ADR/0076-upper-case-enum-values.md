# 列挙の値は、詳細クラス図の列挙のメンバーの名前と同じ大文字にする

## ステータス

決定

## 背景

- [詳細クラス図](../class/design-class-diagram-entity.puml) には列挙が 7 つある (`PunchType` `AttendanceCorrectionRequestStatus` `ShiftRescheduleRequestStatus` `ShiftPreferenceStatus` `ShiftStatus` `AttendanceStatus` `NotificationTargetType`)。メンバーは `CLOCK_IN` `PENDING` のように大文字で書いてある。
- 詳細クラス図は、想定している実装を書いたもので、名前は PEP 8 に沿って書いてある (PM、2026/12/10)。backend のコーディング規約の案 ([#123](https://github.com/KIS18-GDS-Team7/Kinchan/pull/123)) は PEP 8 をベースとし、定数を大文字の SNAKE_CASE としている。
- [テーブルレイアウト](../table-layout/table-layout.md) ([#150](https://github.com/KIS18-GDS-Team7/Kinchan/pull/150)) は、列挙の値を `clock_in` `pending` のように小文字で書いていた。CHECK 制約、条件つきの UNIQUE 索引、既定値の 40 か所である。最初の版 (2026/12/03) から小文字で、小文字にした理由は ADR・README・PR に書かれていない (2026/12/10 時点)。
- #123 の案は、取り得る値が決まっている field を `models.TextChoices` で定義するとしている。`TextChoices` は、メンバーの名前と DB に保存する値を別に持てる。名前を `CLOCK_IN`、値を `clock_in` にすることも、名前と値をどちらも `CLOCK_IN` にすることもできる。
- 列挙の値は、実装 (`TextChoices`)、DB に保存する値、API の要求と応答の値の 3 か所に現れる。名前と値を別にすると、詳細クラス図は名前を、テーブルレイアウトは値を書くことになり、API の仕様はどちらを使うかを別に決めることになる。
- `docs/` の中で列挙の値を書いているのは、詳細クラス図、テーブルレイアウト、[ADR-0049](./0049-shift-status-published-as-state.md) (`DRAFT` と `PUBLISHED`) である。小文字で書いているのは、テーブルレイアウトだけである。ER 図には値の記述が無い (2026/12/10 時点)。
- frontend のモック ([#120](https://github.com/KIS18-GDS-Team7/Kinchan/pull/120)) は backend と通信しない。打刻種類を `出勤`、処理状態を `pending`、勤務ステータスを `off` `working` `break` のように、モックだけの値で持つ (2026/12/10 時点)。

## 決定

- 列挙の値は、詳細クラス図の列挙のメンバーの名前と同じ大文字の文字列とする (PM、2026/12/10)。
  - 実装では、`TextChoices` のメンバーの名前と値を同じにする (`CLOCK_IN = "CLOCK_IN"`)。
  - DB には、この値を保存する。
  - API の要求と応答でも、この値を使う。
- テーブルレイアウトの列挙の値を、大文字に直す (PM、2026/12/10)。制約と索引の名前 (`shift_preference_draft_not_submitted` など) は変えない。
- 列挙やメンバーを足すときは、詳細クラス図に大文字で足し、同じ値をテーブルレイアウトと API の仕様に書く。DB に保存せず、API の応答だけで使う列挙 (36協定の警告) は、`backend/openapi.yaml` に大文字で書く。
- 次のことは、この ADR では決めない。
  - 列挙の値の日本語名 (「出勤」など) を、backend と frontend のどちらが持つか。受け付けない理由の文言は [ADR-0078](./0078-error-responses.md)、判定と集計の文言は [ADR-0079](./0079-fetch-operations-per-entity.md) で決める。
