# 日付と時刻は日本時間で扱い、日付と時刻から日時を作る式にはタイムゾーンを書く

## ステータス

決定

## 背景

- 日付と時刻をどのタイムゾーンで扱うかを決めた記述が、`main` の ADR・要件定義書・ER 図の README に無かった (2026/12/09 時点)。`TIME_ZONE = "Asia/Tokyo"` は backend のコーディング規約案 ([#123](https://github.com/KIS18-GDS-Team7/Kinchan/pull/123)) にあるだけで、frontend の規約案 ([#140](https://github.com/KIS18-GDS-Team7/Kinchan/pull/140)) では日時の扱いが未決である。
- 勤怠とシフトは、勤務日・対象日・対象期間などの日付と、開始時刻・終了時刻などの時刻で表す。日をまたぐ勤務は出勤打刻の日の勤怠記録に属し、シフトは終了時刻が開始時刻より前であることで日をまたぐことを表す ([ADR-0014](./0014-time-precision-and-overnight-work.md))。当日以降・当日以前の判定 (UC-201・UC-306 ほか) や当月の残業時間の集計 ([ADR-0009](./0009-overtime-warning.md)) も、日付の区切りに依存する。どのタイムゾーンで区切るかが決まっていないと、これらの判定がずれる。
- テーブルレイアウト ([#150](https://github.com/KIS18-GDS-Team7/Kinchan/pull/150)) の `shift.start_at`・`shift.end_at` は、勤務日と時刻から作る生成列で、式にタイムゾーンが無い (`work_date + start_time`)。この式の結果はタイムゾーンを持たない日時で、PostgreSQL はこれを `timestamptz` の列に入れるとき、書き込む接続の TimeZone の時刻として読む。
  - Django は `USE_TZ = True` のとき、接続の TimeZone を UTC にする。このため、Django から登録した 09:00〜18:00 のシフトが 18:00〜翌 03:00 (日本時間) として保存される (#150 のコメント、PostgreSQL 17.12・Django 6.1.4 で確認)。
  - TimeZone の違う接続から書いた行が混ざると、シフトの重なりの禁止 (`shift_no_overlap`) も重なりを見逃す。同じ従業員の同じ 09:00〜18:00 を UTC と日本時間の接続から 1 件ずつ入れると、2 件とも登録された (PostgreSQL 16.14・17.12 で確認)。
  - 式を `(work_date + start_time) AT TIME ZONE 'Asia/Tokyo'` とすると、どの接続から書いても 09:00〜18:00 (日本時間) になり、重なりも拒否される (同)。
- 検討した案。
  - Django の `DATABASES` の `TIME_ZONE` を `"Asia/Tokyo"` にして、接続の TimeZone を日本時間にする案。Django の接続は日本時間になるが、値が接続の設定に依存する点は変わらず、psql など別の接続から書くと同じずれが起きる (#150 のコメント)。
  - 日時をすべてタイムゾーンを持たない値 (`timestamp`) で保存する案。どの時点かが値から決まらず、現在時刻との比較で接続の TimeZone に依存する。
- 要件定義書・ユースケースに、日本時間以外のタイムゾーンで勤怠やシフトを扱う記述は無い (2026/12/09 時点)。日本時間には夏時間が無い。

## 決定

- 日付と時刻は日本時間 (`Asia/Tokyo`) で扱う。勤務日・対象日・対象期間などの日付と、開始時刻・終了時刻などの時刻は、日本時間の日付・時刻として読む。日をまたぐかの判定 (ADR-0014)、当日・過去日の判定、当月の集計 (ADR-0009) の日付の区切りも日本時間とする。
- 打刻日時・送信日時・受付期間の開始日時と終了日時など、時点を表す値は PostgreSQL の `timestamptz` で保存する ([ADR-0047](./0047-use-postgresql.md))。
- 日付と時刻から時点を作る式 (生成列、CHECK・EXCLUDE 制約、索引の式を含む) には、タイムゾーンを `AT TIME ZONE 'Asia/Tokyo'` で書く。式の結果を接続の TimeZone の設定に依存させない。
- backend は Django の `USE_TZ = True`、`TIME_ZONE = "Asia/Tokyo"` とする ([ADR-0033](./0033-use-django-for-backend.md))。`DATABASES` の `TIME_ZONE` を設定した場合も、式のタイムゾーンは省かない。
- 画面には日付と時刻を日本時間で表示し、入力された日付と時刻は日本時間として受け取る。
- 所属単位ごとに異なるタイムゾーンを持たせることは、この ADR では扱わない。
