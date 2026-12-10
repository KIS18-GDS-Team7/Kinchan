# テーブルレイアウト

Kinchan のテーブルの定義。[#45](https://github.com/KIS18-GDS-Team7/Kinchan/issues/45) の成果物。
ER 図 ([#44](https://github.com/KIS18-GDS-Team7/Kinchan/issues/44)) が表せないもの (CHECK 制約・外部キーを消そうとしたときの動き・索引・トリガー) を含む。

**この文書が定義である。** 直すときはこの文書を直す。書いた内容が実装できるかは、Django と PostgreSQL 17 に実際に作って確かめてある。制約が効くか 19 件、通ってはいけない操作が通らないか 16 件を試し、拒否されるべき 9 件のうち 6 件が最初は通ったため、複合外部キーと履歴の削除を禁じるトリガーを足した。手順は [README](README.md) にある。

DBMS は PostgreSQL ([ADR-0047](../ADR/0047-use-postgresql.md))。テーブルは 18 個。

## テーブルの一覧

| 分類 | 物理名 | 論理名 | 列数 | 説明 |
| --- | --- | --- | --- | --- |
| 組織・権限 | `organization_unit` | 所属単位 | 3 | 所属単位。入れ子にしない (ADR-0007、UC-108)。削除は論理削除 (ADR-0069、#148) |
| 組織・権限 | `organization_unit_reference_history` | 所属単位の参照履歴 | 2 | 所属単位の参照履歴。所属か管理先に指定されたことがある所属単位を記録する (UC-110、ADR-0061、ADR-0073) |
| 組織・権限 | `master_data_manager` | マスタ管理者 | 1 | マスタ管理者権限 (ADR-0012)。設計クラス図では User と 0..1 -- 1 の別クラス |
| 組織・権限 | `attendance_manager` | 勤怠管理者 | 1 | 勤怠管理者権限 (ADR-0012)。管理先を 1 つ以上持てる (ADR-0007) |
| 組織・権限 | `managed_unit` | 管理先 | 2 | 管理先。勤怠管理者と所属単位の多対多 (ADR-0007、UC-109) |
| 組織・権限 | `shift_preference_period` | シフト対象受付期間 | 6 | シフト対象受付期間 (ADR-0008、UC-215) |
| 組織・権限 | `notification` | 通知 | 6 | 通知。アプリ内だけで提示する (ADR-0006) |
| ユーザー・勤怠 | `user` | 従業員 | 7 | 従業員。すべてのユーザーが従業員として振る舞える (ADR-0012) |
| ユーザー・勤怠 | `attendance_record` | 勤怠記録 | 4 | 勤怠記録。日次 (設計クラス図のノート)。作成時の所属を持つ (ADR-0061) |
| ユーザー・勤怠 | `punch` | 打刻 | 5 | 打刻。打刻日時は秒まで (ADR-0014) |
| ユーザー・勤怠 | `attendance_correction_request` | 勤怠修正申請 | 8 | 勤怠修正申請。同じ対象日の「未処理」は 1 件まで (UC-306 Alt-3) |
| ユーザー・勤怠 | `corrected_punch` | 修正後の打刻 | 4 | 修正後の打刻。申請中の内容を勤怠記録の打刻と混ぜないよう別クラスにする (設計クラス図) |
| ユーザー・勤怠 | `attendance_correction_history` | 勤怠修正履歴 | 7 | 勤怠修正履歴。修正前の内容は属性に写さず、置き換えた打刻への関連で持つ (ADR-0054) |
| シフト | `shift` | シフト | 9 | シフト。下書きと公開済がある (ADR-0018、ADR-0049)。削除は論理削除 (ADR-0069、#148) |
| シフト | `shift_preference` | シフト希望 | 9 | シフト希望。1 件は 1 日分 (ADR-0016) |
| シフト | `shift_reschedule_request` | シフト日時変更申請 | 9 | シフト日時変更申請。同じシフトの「未処理」は 1 件まで (UC-309 備考7) |
| シフト | `shift_change_history` | シフト変更履歴 | 9 | シフト変更履歴。変更前の値を型のある 3 属性で持つ (ADR-0054) |
| シフト | `shift_deletion_history` | シフト削除履歴 | 3 | シフト削除履歴。削除した内容は写さず、シフトへの関連で読む (ADR-0054) |

## 読み方

- **NULL** の ○ は NULL を許す列。空欄は NOT NULL
- **既定値** の「(アプリ)」は Django が入れる値。DB の既定値ではないので、SQL で直接入れるときは値を渡す
- **既定値** が空欄の列は、値を必ず入れる
- **キー** の `FK→x` は x への外部キー。親を消そうとしたときの動きは、各テーブルの制約の表に書く
- **キー** の `PK / FK→x` は、親 (x) の主キーをそのまま主キーにしている列。どのテーブルが代理キー (`id`) を置かないかは「主キーの決め方」に書く
- 制約の表の「親を消すとき」は Django の `on_delete` の動き。DB の外部キーに `ON DELETE` は付けていないので、SQL で直接親を消すとどの外部キーでも拒否される
- **索引** の表の「種類」は UNIQUE 索引かどうか。「1 件まで」などの条件は UNIQUE 索引で保証する
- 生成列の開始日時・終了日時は日本時間で作る。式に `AT TIME ZONE` を書かないと、書き込む接続の TimeZone で値が変わる (ADR-0072、[#152](https://github.com/KIS18-GDS-Team7/Kinchan/pull/152))
- 日本語名は model の `verbose_name`。[設計クラス図](../class/design-class-diagram-entity.puml) の属性名に合わせてある

## 主キーの決め方

次の 3 つすべてに当てはまる列の組があるテーブルは、代理キー (`id`) を置かず、その組を主キーにする ([ADR-0070](../ADR/0070-primary-key-without-surrogate.md))。

1. NOT NULL である。
2. 値が変わらない。
3. 組が 2 列以上の場合、そのテーブルが他のテーブルから参照されていない。Django が複合主キーを参照する外部キーを許さないためである。

当てはまるのは 5 テーブルで、主キーの形は 3 つある。

| テーブル | 主キー | 形 |
| --- | --- | --- |
| `master_data_manager` | `user_id` | 親の主キーをそのまま (従業員と 1 対 1) |
| `attendance_manager` | `user_id` | 親の主キーをそのまま (従業員と 1 対 1) |
| `shift_deletion_history` | `shift_id` | 親の主キーをそのまま (シフトと 1 対 1) |
| `managed_unit` | `(attendance_manager_id, organization_unit_id)` | 構成する外部キーの複合主キー |
| `organization_unit_reference_history` | `(organization_unit_id, reference_type)` | 外部キーと参照種類の複合主キー ([ADR-0073](../ADR/0073-organization-unit-reference-history.md)) |

残る 13 テーブルは代理キーのままである。理由は 3 つに分かれる。

- 2 列以上の組でしか識別できず、他のテーブルから参照されている。`attendance_record` は従業員と対象日で識別できるが、打刻・勤怠修正申請・勤怠修正履歴の 3 つから参照される
- 値が変わる列しか無い。`user` のユーザーID は変更でき (UC-102)、`organization_unit` の名称の変更は TBD である (UC-108 備考3)
- 主キーにできる列が NULL を許す。`attendance_correction_history`・`shift_change_history`・`shift_preference` が当てはまる

## 組織・権限

### `organization_unit` (所属単位)

所属単位。入れ子にしない (ADR-0007、UC-108)。
削除は論理削除で、削除日時を入れる (ADR-0069、#148)。削除できるのは未使用の所属単位だけ (UC-110、ADR-0061)。
未使用かどうかは、所属単位の参照履歴・シフト対象受付期間・勤怠記録のどれからも参照されていないことで判定する (ADR-0073)。
同じ名称を登録できないのは、削除されていない所属単位の中だけ (UC-108 Alt-2、UC-110 事後条件)。条件つきの UNIQUE 索引で表す。

| # | 列 | 論理名 | 型 | NULL | 既定値 | キー | 備考 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `id` | ID | bigint |  | 自動採番 | PK |  |
| 2 | `name` | 名称 | text |  |  |  |  |
| 3 | `deleted_at` | 削除日時 | timestamptz | ○ |  |  |  |

**制約**

| 名前 | 種類 | 定義 |
| --- | --- | --- |
| `organization_unit_pkey` | 主キー | `PRIMARY KEY (id)` |
| `organization_unit_name_not_blank` | CHECK | `CHECK ((NOT (name = ''::text)))` |

**索引** (制約が作るものを除く)

| 名前 | 種類 | 定義 |
| --- | --- | --- |
| `organization_unit_one_active_per_name` | UNIQUE | `public.organization_unit USING btree (name) WHERE (deleted_at IS NULL)` |

### `organization_unit_reference_history` (所属単位の参照履歴)

所属単位の参照履歴 (要件定義書 4 章)。所属か管理先に指定されたことがある所属単位を記録する (UC-110 備考3、ADR-0061)。
所属単位と参照種類の組ごとに 1 行で、誰がいつ指定したかは持たない (ADR-0073)。
所属を設定・変更したとき (UC-105・106) と、管理先を割り当てたとき (UC-109) に記録する。所属の変更や管理先の入れ替えで今の参照が外れても残す。

| # | 列 | 論理名 | 型 | NULL | 既定値 | キー | 備考 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `reference_type` | 参照種類 | varchar(20) |  |  | PK | `AFFILIATION` は所属、`MANAGED_UNIT` は管理先 |
| 2 | `organization_unit_id` | 所属単位 | bigint |  |  | PK / FK→organization_unit |  |

**制約**

| 名前 | 種類 | 定義 |
| --- | --- | --- |
| `organization_unit_reference_history_pkey` | 主キー | `PRIMARY KEY (organization_unit_id, reference_type)` |
| `organization_unit_re_organization_unit_id_08f3155a_fk_organizat` | 外部キー | `FOREIGN KEY (organization_unit_id) REFERENCES organization_unit(id) DEFERRABLE INITIALLY DEFERRED` — 親を消すとき: PROTECT (子があると親を消せない) |
| `organization_unit_reference_history_reference_type_valid` | CHECK | `CHECK (((reference_type)::text = ANY ((ARRAY['AFFILIATION'::character varying, 'MANAGED_UNIT'::character varying])::text[])))` |

**索引** (制約が作るものを除く)

| 名前 | 種類 | 定義 |
| --- | --- | --- |
| `organization_unit_referenc_organization_unit_id_08f3155a` | 索引 | `public.organization_unit_reference_history USING btree (organization_unit_id)` |

**トリガー**

| 名前 | 定義 |
| --- | --- |
| `organization_unit_reference_history_no_delete` | `BEFORE DELETE ON public.organization_unit_reference_history FOR EACH ROW EXECUTE FUNCTION kinchan_forbid_delete()` |

### `master_data_manager` (マスタ管理者)

マスタ管理者権限 (ADR-0012)。設計クラス図では User と 0..1 -- 1 の別クラス。

| # | 列 | 論理名 | 型 | NULL | 既定値 | キー | 備考 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `user_id` | ユーザー | bigint |  |  | PK / FK→user |  |

**制約**

| 名前 | 種類 | 定義 |
| --- | --- | --- |
| `master_data_manager_pkey` | 主キー | `PRIMARY KEY (user_id)` |
| `master_data_manager_user_id_2de16742_fk_user_id` | 外部キー | `FOREIGN KEY (user_id) REFERENCES "user"(id) DEFERRABLE INITIALLY DEFERRED` — 親を消すとき: CASCADE (親を消すと一緒に消える) |

### `attendance_manager` (勤怠管理者)

勤怠管理者権限 (ADR-0012)。管理先を 1 つ以上持てる (ADR-0007)。

| # | 列 | 論理名 | 型 | NULL | 既定値 | キー | 備考 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `user_id` | ユーザー | bigint |  |  | PK / FK→user |  |

**制約**

| 名前 | 種類 | 定義 |
| --- | --- | --- |
| `attendance_manager_pkey` | 主キー | `PRIMARY KEY (user_id)` |
| `attendance_manager_user_id_9e164245_fk_user_id` | 外部キー | `FOREIGN KEY (user_id) REFERENCES "user"(id) DEFERRABLE INITIALLY DEFERRED` — 親を消すとき: CASCADE (親を消すと一緒に消える) |

### `managed_unit` (管理先)

管理先。勤怠管理者と所属単位の多対多 (ADR-0007、UC-109)。

| # | 列 | 論理名 | 型 | NULL | 既定値 | キー | 備考 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `organization_unit_id` | 管理先 | bigint |  |  | PK / FK→organization_unit |  |
| 2 | `attendance_manager_id` | 勤怠管理者 | bigint |  |  | PK / FK→attendance_manager |  |

**制約**

| 名前 | 種類 | 定義 |
| --- | --- | --- |
| `managed_unit_pkey` | 主キー | `PRIMARY KEY (attendance_manager_id, organization_unit_id)` |
| `managed_unit_attendance_manager_i_d21ec861_fk_attendanc` | 外部キー | `FOREIGN KEY (attendance_manager_id) REFERENCES attendance_manager(user_id) DEFERRABLE INITIALLY DEFERRED` — 親を消すとき: CASCADE (親を消すと一緒に消える) |
| `managed_unit_organization_unit_id_dc06b57d_fk_organizat` | 外部キー | `FOREIGN KEY (organization_unit_id) REFERENCES organization_unit(id) DEFERRABLE INITIALLY DEFERRED` — 親を消すとき: PROTECT (子があると親を消せない) |

**索引** (制約が作るものを除く)

| 名前 | 種類 | 定義 |
| --- | --- | --- |
| `managed_unit_attendance_manager_id_d21ec861` | 索引 | `public.managed_unit USING btree (attendance_manager_id)` |
| `managed_unit_organization_unit_id_dc06b57d` | 索引 | `public.managed_unit USING btree (organization_unit_id)` |

### `shift_preference_period` (シフト対象受付期間)

シフト対象受付期間 (ADR-0008、UC-215)。
同じ所属単位の対象期間は重ならない (UC-215 備考4、暫定)。EXCLUDE で表す (ADR-0047)。

| # | 列 | 論理名 | 型 | NULL | 既定値 | キー | 備考 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `id` | ID | bigint |  | 自動採番 | PK |  |
| 2 | `target_start_date` | 対象期間開始日 | date |  |  |  |  |
| 3 | `target_end_date` | 対象期間終了日 | date |  |  |  |  |
| 4 | `acceptance_start_at` | 受付期間開始日時 | timestamptz |  |  |  |  |
| 5 | `acceptance_end_at` | 受付期間終了日時 | timestamptz |  |  |  |  |
| 6 | `organization_unit_id` | 所属単位 | bigint |  |  | FK→organization_unit |  |

**制約**

| 名前 | 種類 | 定義 |
| --- | --- | --- |
| `shift_preference_period_pkey` | 主キー | `PRIMARY KEY (id)` |
| `shift_preference_per_organization_unit_id_82ac66b6_fk_organizat` | 外部キー | `FOREIGN KEY (organization_unit_id) REFERENCES organization_unit(id) DEFERRABLE INITIALLY DEFERRED` — 親を消すとき: PROTECT (子があると親を消せない) |
| `shift_preference_period_acceptance_order` | CHECK | `CHECK ((acceptance_start_at < acceptance_end_at))` |
| `shift_preference_period_target_order` | CHECK | `CHECK ((target_start_date <= target_end_date))` |
| `shift_preference_period_no_overlap` | EXCLUDE | `EXCLUDE USING gist (organization_unit_id WITH =, daterange(target_start_date, target_end_date, '[]'::text) WITH &&)` |

**索引** (制約が作るものを除く)

| 名前 | 種類 | 定義 |
| --- | --- | --- |
| `shift_preference_period_organization_unit_id_82ac66b6` | 索引 | `public.shift_preference_period USING btree (organization_unit_id)` |

### `notification` (通知)

通知。アプリ内だけで提示する (ADR-0006)。
関連対象は種類と ID の組で指し、FK は張らない (設計クラス図 Notification)。
既読の状態は持たない (#100 [3] が未決)。

| # | 列 | 論理名 | 型 | NULL | 既定値 | キー | 備考 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `id` | ID | bigint |  | 自動採番 | PK |  |
| 2 | `content` | 内容 | text |  |  |  |  |
| 3 | `created_at` | 作成日時 | timestamptz |  | (アプリ) 作成時刻 |  |  |
| 4 | `target_type` | 関連対象種類 | varchar(40) | ○ |  |  |  |
| 5 | `target_id` | 関連対象ID | bigint | ○ |  |  |  |
| 6 | `user_id` | 宛先 | bigint |  |  | FK→user |  |

**制約**

| 名前 | 種類 | 定義 |
| --- | --- | --- |
| `notification_pkey` | 主キー | `PRIMARY KEY (id)` |
| `notification_user_id_1002fc38_fk_user_id` | 外部キー | `FOREIGN KEY (user_id) REFERENCES "user"(id) DEFERRABLE INITIALLY DEFERRED` — 親を消すとき: CASCADE (親を消すと一緒に消える) |
| `notification_target_pair` | CHECK | `CHECK ((((target_id IS NULL) AND (target_type IS NULL)) OR ((target_id IS NOT NULL) AND (target_type IS NOT NULL))))` |

**索引** (制約が作るものを除く)

| 名前 | 種類 | 定義 |
| --- | --- | --- |
| `notification_for_user` | 索引 | `public.notification USING btree (user_id, created_at DESC)` |
| `notification_user_id_1002fc38` | 索引 | `public.notification USING btree (user_id)` |

## ユーザー・勤怠

### `user` (従業員)

従業員。すべてのユーザーが従業員として振る舞える (ADR-0012)。
パスワードは Django の標準の認証でハッシュ化する (設計クラス図のノート、ADR-0033)。
ユーザーID は AbstractUser の username をそのまま使う (列名は username)。

| # | 列 | 論理名 | 型 | NULL | 既定値 | キー | 備考 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `id` | ID | bigint |  | 自動採番 | PK |  |
| 2 | `password` | パスワード | varchar(128) |  |  |  |  |
| 3 | `username` | ユーザーID | varchar(20) |  |  |  |  |
| 4 | `name` | 氏名 | varchar(30) |  |  |  |  |
| 5 | `attendance_status` | 勤務ステータス | varchar(20) |  | (アプリ) `off_duty` |  |  |
| 6 | `deleted_at` | 削除日時 | timestamptz | ○ |  |  |  |
| 7 | `organization_unit_id` | 所属 | bigint | ○ |  | FK→organization_unit |  |

**制約**

| 名前 | 種類 | 定義 |
| --- | --- | --- |
| `user_pkey` | 主キー | `PRIMARY KEY (id)` |
| `user_username_key` | UNIQUE | `UNIQUE (username)` |
| `user_organization_unit_id_37c423fe_fk_organization_unit_id` | 外部キー | `FOREIGN KEY (organization_unit_id) REFERENCES organization_unit(id) DEFERRABLE INITIALLY DEFERRED` — 親を消すとき: PROTECT (子があると親を消せない) |
| `user_attendance_status_valid` | CHECK | `CHECK (((attendance_status)::text = ANY ((ARRAY['off_duty'::character varying, 'on_duty'::character varying, 'on_break'::character varying])::text[])))` |
| `user_name_not_blank` | CHECK | `CHECK ((NOT ((name)::text = ''::text)))` |
| `user_user_id_format` | CHECK | `CHECK (((username)::text ~ '^[A-Za-z0-9._-]{4,20}$'::text))` |

**索引** (制約が作るものを除く)

| 名前 | 種類 | 定義 |
| --- | --- | --- |
| `user_organization_unit_id_37c423fe` | 索引 | `public."user" USING btree (organization_unit_id)` |
| `user_username_cf016618_like` | 索引 | `public."user" USING btree (username varchar_pattern_ops)` |

### `attendance_record` (勤怠記録)

勤怠記録。日次 (設計クラス図のノート)。
日をまたぐ勤務は出勤打刻をした日の勤怠記録に属する (ADR-0014)。
作成した時点の従業員の所属を持つ。その後に所属を変更しても変えない (ADR-0061)。
勤怠記録を作る従業員には所属がある (UC-304・306 の事前条件。UC-208・210 の対象は管理先の従業員) ので、NULL を許さない (ADR-0073)。

| # | 列 | 論理名 | 型 | NULL | 既定値 | キー | 備考 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `id` | ID | bigint |  | 自動採番 | PK |  |
| 2 | `target_date` | 対象日 | date |  |  |  |  |
| 3 | `user_id` | 従業員 | bigint |  |  | FK→user |  |
| 4 | `organization_unit_id` | 作成時の所属 | bigint |  |  | FK→organization_unit |  |

**制約**

| 名前 | 種類 | 定義 |
| --- | --- | --- |
| `attendance_record_pkey` | 主キー | `PRIMARY KEY (id)` |
| `attendance_record_id_user_date_key` | UNIQUE | `UNIQUE (id, user_id, target_date)` |
| `attendance_record_id_user_key` | UNIQUE | `UNIQUE (id, user_id)` |
| `attendance_record_one_per_date` | UNIQUE | `UNIQUE (user_id, target_date)` |
| `attendance_record_organization_unit_id_b0f8ff61_fk_organizat` | 外部キー | `FOREIGN KEY (organization_unit_id) REFERENCES organization_unit(id) DEFERRABLE INITIALLY DEFERRED` — 親を消すとき: PROTECT (子があると親を消せない) |
| `attendance_record_user_id_d62e1233_fk_user_id` | 外部キー | `FOREIGN KEY (user_id) REFERENCES "user"(id) DEFERRABLE INITIALLY DEFERRED` — 親を消すとき: PROTECT (子があると親を消せない) |

**索引** (制約が作るものを除く)

| 名前 | 種類 | 定義 |
| --- | --- | --- |
| `attendance_record_organization_unit_id_b0f8ff61` | 索引 | `public.attendance_record USING btree (organization_unit_id)` |
| `attendance_record_user_id_d62e1233` | 索引 | `public.attendance_record USING btree (user_id)` |

### `punch` (打刻)

打刻。打刻日時は秒まで (ADR-0014)。
修正で置き換えた打刻は消さずに残し、勤怠修正履歴につなぐ (ADR-0054)。
置き換えの印や日時は持たない。correction_history_id が NULL のものが現在の打刻。

| # | 列 | 論理名 | 型 | NULL | 既定値 | キー | 備考 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `id` | ID | bigint |  | 自動採番 | PK |  |
| 2 | `type` | 打刻種類 | varchar(20) |  |  |  |  |
| 3 | `punched_at` | 打刻日時 | timestamptz |  |  |  |  |
| 4 | `attendance_record_id` | 勤怠記録 | bigint |  |  | FK→attendance_record |  |
| 5 | `correction_history_id` | 置き換えた修正履歴 | bigint | ○ |  | FK→attendance_correction_history |  |

**制約**

| 名前 | 種類 | 定義 |
| --- | --- | --- |
| `punch_pkey` | 主キー | `PRIMARY KEY (id)` |
| `punch_attendance_record_id_cd027a06_fk_attendance_record_id` | 外部キー | `FOREIGN KEY (attendance_record_id) REFERENCES attendance_record(id) DEFERRABLE INITIALLY DEFERRED` — 親を消すとき: CASCADE (親を消すと一緒に消える) |
| `punch_correction_history_i_cc4cb00e_fk_attendanc` | 外部キー | `FOREIGN KEY (correction_history_id) REFERENCES attendance_correction_history(id) DEFERRABLE INITIALLY DEFERRED` — 親を消すとき: PROTECT (子があると親を消せない) |
| `punch_type_valid` | CHECK | `CHECK (((type)::text = ANY ((ARRAY['clock_in'::character varying, 'clock_out'::character varying, 'break_start'::character varying, 'break_end'::character varying])::text[])))` |

**索引** (制約が作るものを除く)

| 名前 | 種類 | 定義 |
| --- | --- | --- |
| `punch_attendance_record_id_cd027a06` | 索引 | `public.punch USING btree (attendance_record_id)` |
| `punch_correction_history_id_cc4cb00e` | 索引 | `public.punch USING btree (correction_history_id)` |
| `punch_current` | 索引 | `public.punch USING btree (attendance_record_id, punched_at) WHERE (correction_history_id IS NULL)` |

### `attendance_correction_request` (勤怠修正申請)

勤怠修正申請。同じ対象日の「未処理」は 1 件まで (UC-306 Alt-3)。

| # | 列 | 論理名 | 型 | NULL | 既定値 | キー | 備考 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `id` | ID | bigint |  | 自動採番 | PK |  |
| 2 | `target_date` | 対象日 | date |  |  |  |  |
| 3 | `request_reason` | 申請理由 | text |  |  |  |  |
| 4 | `submitted_at` | 送信日時 | timestamptz |  | (アプリ) 作成時刻 |  |  |
| 5 | `status` | 処理状態 | varchar(20) |  | (アプリ) `pending` |  |  |
| 6 | `rejection_reason` | 却下理由 | text |  |  |  |  |
| 7 | `user_id` | 従業員 | bigint |  |  | FK→user |  |
| 8 | `attendance_record_id` | 対象の勤怠記録 | bigint | ○ |  | FK→attendance_record |  |

**制約**

| 名前 | 種類 | 定義 |
| --- | --- | --- |
| `attendance_correction_request_pkey` | 主キー | `PRIMARY KEY (id)` |
| `attendance_correctio_attendance_record_id_a6b2d282_fk_attendanc` | 外部キー | `FOREIGN KEY (attendance_record_id) REFERENCES attendance_record(id) DEFERRABLE INITIALLY DEFERRED` — 親を消すとき: SET_NULL (親を消すと NULL になる) |
| `attendance_correction_request_record_matches` | 外部キー | `FOREIGN KEY (attendance_record_id, user_id, target_date) REFERENCES attendance_record(id, user_id, target_date)` — 親を消すとき: SET_NULL (親を消すと NULL になる) |
| `attendance_correction_request_user_id_16e07657_fk_user_id` | 外部キー | `FOREIGN KEY (user_id) REFERENCES "user"(id) DEFERRABLE INITIALLY DEFERRED` — 親を消すとき: PROTECT (子があると親を消せない) |
| `attendance_correction_request_reason_not_blank` | CHECK | `CHECK ((NOT (request_reason = ''::text)))` |
| `attendance_correction_request_rejection_reason_only_when_reject` | CHECK | `CHECK ((((status)::text = 'rejected'::text) OR (rejection_reason = ''::text)))` |
| `attendance_correction_request_status_valid` | CHECK | `CHECK (((status)::text = ANY ((ARRAY['pending'::character varying, 'approved'::character varying, 'rejected'::character varying, 'withdrawn'::character varying])::text[])))` |

**索引** (制約が作るものを除く)

| 名前 | 種類 | 定義 |
| --- | --- | --- |
| `acr_by_status` | 索引 | `public.attendance_correction_request USING btree (status, target_date)` |
| `attendance_correction_request_attendance_record_id_a6b2d282` | 索引 | `public.attendance_correction_request USING btree (attendance_record_id)` |
| `attendance_correction_request_one_pending` | UNIQUE | `public.attendance_correction_request USING btree (user_id, target_date) WHERE ((status)::text = 'pending'::text)` |
| `attendance_correction_request_user_id_16e07657` | 索引 | `public.attendance_correction_request USING btree (user_id)` |

### `corrected_punch` (修正後の打刻)

修正後の打刻。申請中の内容を勤怠記録の打刻と混ぜないよう別クラスにする (設計クラス図)。

| # | 列 | 論理名 | 型 | NULL | 既定値 | キー | 備考 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `id` | ID | bigint |  | 自動採番 | PK |  |
| 2 | `type` | 打刻種類 | varchar(20) |  |  |  |  |
| 3 | `punched_at` | 打刻日時 | timestamptz |  |  |  |  |
| 4 | `request_id` | 勤怠修正申請 | bigint |  |  | FK→attendance_correction_request |  |

**制約**

| 名前 | 種類 | 定義 |
| --- | --- | --- |
| `corrected_punch_pkey` | 主キー | `PRIMARY KEY (id)` |
| `corrected_punch_request_id_b1f91f68_fk_attendanc` | 外部キー | `FOREIGN KEY (request_id) REFERENCES attendance_correction_request(id) DEFERRABLE INITIALLY DEFERRED` — 親を消すとき: CASCADE (親を消すと一緒に消える) |
| `corrected_punch_type_valid` | CHECK | `CHECK (((type)::text = ANY ((ARRAY['clock_in'::character varying, 'clock_out'::character varying, 'break_start'::character varying, 'break_end'::character varying])::text[])))` |

**索引** (制約が作るものを除く)

| 名前 | 種類 | 定義 |
| --- | --- | --- |
| `corrected_punch_request_id_b1f91f68` | 索引 | `public.corrected_punch USING btree (request_id)` |

### `attendance_correction_history` (勤怠修正履歴)

勤怠修正履歴。修正前の内容は属性に写さず、置き換えた打刻への関連で持つ (ADR-0054)。
根拠は申請への関連で表す。つながっていれば UC-208、いなければ UC-210 (ADR-0054)。

| # | 列 | 論理名 | 型 | NULL | 既定値 | キー | 備考 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `id` | ID | bigint |  | 自動採番 | PK |  |
| 2 | `corrected_at` | 修正日時 | timestamptz |  | (アプリ) 作成時刻 |  |  |
| 3 | `correction_reason` | 修正理由 | text |  |  |  |  |
| 4 | `corrector_id` | 修正者 | bigint |  |  | FK→user |  |
| 5 | `target_user_id` | 対象の従業員 | bigint |  |  | FK→user |  |
| 6 | `request_id` | 根拠の申請 | bigint | ○ |  | FK→attendance_correction_request |  |
| 7 | `attendance_record_id` | 対象の勤怠記録 | bigint |  |  | FK→attendance_record |  |

**制約**

| 名前 | 種類 | 定義 |
| --- | --- | --- |
| `attendance_correction_history_pkey` | 主キー | `PRIMARY KEY (id)` |
| `attendance_correction_history_request_id_key` | UNIQUE | `UNIQUE (request_id)` |
| `attendance_correctio_attendance_record_id_493d3903_fk_attendanc` | 外部キー | `FOREIGN KEY (attendance_record_id) REFERENCES attendance_record(id) DEFERRABLE INITIALLY DEFERRED` — 親を消すとき: PROTECT (子があると親を消せない) |
| `attendance_correctio_request_id_beb73cb3_fk_attendanc` | 外部キー | `FOREIGN KEY (request_id) REFERENCES attendance_correction_request(id) DEFERRABLE INITIALLY DEFERRED` — 親を消すとき: PROTECT (子があると親を消せない) |
| `attendance_correction_history_corrector_id_53a66377_fk_user_id` | 外部キー | `FOREIGN KEY (corrector_id) REFERENCES "user"(id) DEFERRABLE INITIALLY DEFERRED` — 親を消すとき: PROTECT (子があると親を消せない) |
| `attendance_correction_history_record_matches` | 外部キー | `FOREIGN KEY (attendance_record_id, target_user_id) REFERENCES attendance_record(id, user_id)` — 親を消すとき: PROTECT (子があると親を消せない) |
| `attendance_correction_target_user_id_af566d48_fk_user_id` | 外部キー | `FOREIGN KEY (target_user_id) REFERENCES "user"(id) DEFERRABLE INITIALLY DEFERRED` — 親を消すとき: PROTECT (子があると親を消せない) |
| `attendance_correction_history_reason_not_blank` | CHECK | `CHECK ((NOT (correction_reason = ''::text)))` |

**索引** (制約が作るものを除く)

| 名前 | 種類 | 定義 |
| --- | --- | --- |
| `attendance_correction_history_attendance_record_id_493d3903` | 索引 | `public.attendance_correction_history USING btree (attendance_record_id)` |
| `attendance_correction_history_corrector_id_53a66377` | 索引 | `public.attendance_correction_history USING btree (corrector_id)` |
| `attendance_correction_history_target_user_id_af566d48` | 索引 | `public.attendance_correction_history USING btree (target_user_id)` |

**トリガー**

| 名前 | 定義 |
| --- | --- |
| `attendance_correction_history_no_delete` | `BEFORE DELETE ON public.attendance_correction_history FOR EACH ROW EXECUTE FUNCTION kinchan_forbid_delete()` |

## シフト

### `shift` (シフト)

シフト。下書きと公開済がある (ADR-0018、ADR-0049)。削除は論理削除 (ADR-0069、#148)。
同じ従業員のシフトは時刻が重ならない (UC-201 Alt-3 ほか)。EXCLUDE で表す (ADR-0047)。
開始日時・終了日時は生成列。終了時刻が開始時刻以前なら翌日にする (ADR-0014)。

| # | 列 | 論理名 | 型 | NULL | 既定値 | キー | 備考 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `id` | ID | bigint |  | 自動採番 | PK |  |
| 2 | `work_date` | 勤務日 | date |  |  |  |  |
| 3 | `start_time` | 開始時刻 | time |  |  |  |  |
| 4 | `end_time` | 終了時刻 | time |  |  |  |  |
| 5 | `status` | 状態 | varchar(20) |  | (アプリ) `draft` |  |  |
| 6 | `deleted_at` | 削除日時 | timestamptz | ○ |  |  |  |
| 7 | `user_id` | 従業員 | bigint |  |  | FK→user |  |
| 8 | `start_at` | 開始日時 | timestamptz |  |  | 生成列 | `((work_date + start_time) AT TIME ZONE 'Asia/Tokyo'::text)` |
| 9 | `end_at` | 終了日時 | timestamptz |  |  | 生成列 | `(((work_date + end_time) + CASE WHEN (end_time < start_time) THEN '1 day'::interval ELSE '00:00:00'::interval END) AT TIME ZONE 'Asia/Tokyo'::text)` |

**制約**

| 名前 | 種類 | 定義 |
| --- | --- | --- |
| `shift_pkey` | 主キー | `PRIMARY KEY (id)` |
| `shift_id_user_key` | UNIQUE | `UNIQUE (id, user_id)` |
| `shift_user_id_da1605f4_fk_user_id` | 外部キー | `FOREIGN KEY (user_id) REFERENCES "user"(id) DEFERRABLE INITIALLY DEFERRED` — 親を消すとき: PROTECT (子があると親を消せない) |
| `shift_status_valid` | CHECK | `CHECK (((status)::text = ANY ((ARRAY['draft'::character varying, 'published'::character varying])::text[])))` |
| `shift_times_differ` | CHECK | `CHECK ((NOT (start_time = end_time)))` |
| `shift_no_overlap` | EXCLUDE | `EXCLUDE USING gist (user_id WITH =, tstzrange(start_at, end_at, '[)'::text) WITH &&) WHERE ((deleted_at IS NULL))` |

**索引** (制約が作るものを除く)

| 名前 | 種類 | 定義 |
| --- | --- | --- |
| `shift_active_by_date` | 索引 | `public.shift USING btree (user_id, work_date) WHERE (deleted_at IS NULL)` |
| `shift_user_id_da1605f4` | 索引 | `public.shift USING btree (user_id)` |

### `shift_preference` (シフト希望)

シフト希望。1 件は 1 日分 (ADR-0016)。
取り下げた後も同じ希望日で送信し直せる (ADR-0017) ので、
UNIQUE は「取り下げ」を除いた条件つきにする (ADR-0047)。

| # | 列 | 論理名 | 型 | NULL | 既定値 | キー | 備考 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `id` | ID | bigint |  | 自動採番 | PK |  |
| 2 | `preferred_date` | 希望日 | date |  |  |  |  |
| 3 | `preferred_start_time` | 希望開始時刻 | time |  |  |  |  |
| 4 | `preferred_end_time` | 希望終了時刻 | time |  |  |  |  |
| 5 | `submitted_at` | 送信日時 | timestamptz | ○ |  |  |  |
| 6 | `status` | 処理状態 | varchar(20) |  | (アプリ) `draft` |  |  |
| 7 | `rejection_reason` | 却下理由 | text |  |  |  |  |
| 8 | `shift_id` | 登録されたシフト | bigint | ○ |  | FK→shift |  |
| 9 | `user_id` | 従業員 | bigint |  |  | FK→user |  |

**制約**

| 名前 | 種類 | 定義 |
| --- | --- | --- |
| `shift_preference_pkey` | 主キー | `PRIMARY KEY (id)` |
| `shift_preference_shift_id_key` | UNIQUE | `UNIQUE (shift_id)` |
| `shift_preference_shift_id_1cc665f6_fk_shift_id` | 外部キー | `FOREIGN KEY (shift_id) REFERENCES shift(id) DEFERRABLE INITIALLY DEFERRED` — 親を消すとき: SET_NULL (親を消すと NULL になる) |
| `shift_preference_user_id_83caac8f_fk_user_id` | 外部キー | `FOREIGN KEY (user_id) REFERENCES "user"(id) DEFERRABLE INITIALLY DEFERRED` — 親を消すとき: PROTECT (子があると親を消せない) |
| `shift_preference_draft_not_submitted` | CHECK | `CHECK (((((status)::text = 'draft'::text) AND (submitted_at IS NULL)) OR ((NOT ((status)::text = 'draft'::text)) AND (submitted_at IS NOT NULL))))` |
| `shift_preference_rejection_reason_only_when_rejected` | CHECK | `CHECK ((((status)::text = 'rejected'::text) OR (rejection_reason = ''::text)))` |
| `shift_preference_shift_only_when_approved` | CHECK | `CHECK ((((status)::text = 'approved'::text) OR (shift_id IS NULL)))` |
| `shift_preference_status_valid` | CHECK | `CHECK (((status)::text = ANY ((ARRAY['draft'::character varying, 'pending'::character varying, 'approved'::character varying, 'rejected'::character varying, 'withdrawn'::character varying])::text[])))` |
| `shift_preference_times_differ` | CHECK | `CHECK ((NOT (preferred_start_time = preferred_end_time)))` |

**索引** (制約が作るものを除く)

| 名前 | 種類 | 定義 |
| --- | --- | --- |
| `shift_preference_one_per_date` | UNIQUE | `public.shift_preference USING btree (user_id, preferred_date) WHERE (NOT ((status)::text = 'withdrawn'::text))` |
| `shift_preference_user_id_83caac8f` | 索引 | `public.shift_preference USING btree (user_id)` |

### `shift_reschedule_request` (シフト日時変更申請)

シフト日時変更申請。同じシフトの「未処理」は 1 件まで (UC-309 備考7)。

| # | 列 | 論理名 | 型 | NULL | 既定値 | キー | 備考 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `id` | ID | bigint |  | 自動採番 | PK |  |
| 2 | `new_work_date` | 変更後勤務日 | date |  |  |  |  |
| 3 | `new_start_time` | 変更後開始時刻 | time |  |  |  |  |
| 4 | `new_end_time` | 変更後終了時刻 | time |  |  |  |  |
| 5 | `request_reason` | 申請理由 | text |  |  |  |  |
| 6 | `submitted_at` | 送信日時 | timestamptz |  | (アプリ) 作成時刻 |  |  |
| 7 | `status` | 処理状態 | varchar(20) |  | (アプリ) `pending` |  |  |
| 8 | `rejection_reason` | 却下理由 | text |  |  |  |  |
| 9 | `shift_id` | 対象のシフト | bigint |  |  | FK→shift |  |

**制約**

| 名前 | 種類 | 定義 |
| --- | --- | --- |
| `shift_reschedule_request_pkey` | 主キー | `PRIMARY KEY (id)` |
| `shift_reschedule_request_shift_id_3e9635ba_fk_shift_id` | 外部キー | `FOREIGN KEY (shift_id) REFERENCES shift(id) DEFERRABLE INITIALLY DEFERRED` — 親を消すとき: PROTECT (子があると親を消せない) |
| `shift_reschedule_request_reason_not_blank` | CHECK | `CHECK ((NOT (request_reason = ''::text)))` |
| `shift_reschedule_request_rejection_reason_only_when_rejected` | CHECK | `CHECK ((((status)::text = 'rejected'::text) OR (rejection_reason = ''::text)))` |
| `shift_reschedule_request_status_valid` | CHECK | `CHECK (((status)::text = ANY ((ARRAY['pending'::character varying, 'approved'::character varying, 'rejected'::character varying, 'withdrawn'::character varying])::text[])))` |
| `shift_reschedule_request_times_differ` | CHECK | `CHECK ((NOT (new_start_time = new_end_time)))` |

**索引** (制約が作るものを除く)

| 名前 | 種類 | 定義 |
| --- | --- | --- |
| `shift_reschedule_request_one_pending` | UNIQUE | `public.shift_reschedule_request USING btree (shift_id) WHERE ((status)::text = 'pending'::text)` |
| `shift_reschedule_request_shift_id_3e9635ba` | 索引 | `public.shift_reschedule_request USING btree (shift_id)` |
| `srr_by_status` | 索引 | `public.shift_reschedule_request USING btree (status)` |

### `shift_change_history` (シフト変更履歴)

シフト変更履歴。変更前の値を型のある 3 属性で持つ (ADR-0054)。
承認済の申請の変更前の値は、つながっている変更履歴から読む (UC-212・UC-318)。

| # | 列 | 論理名 | 型 | NULL | 既定値 | キー | 備考 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `id` | ID | bigint |  | 自動採番 | PK |  |
| 2 | `operated_at` | 操作日時 | timestamptz |  | (アプリ) 作成時刻 |  |  |
| 3 | `previous_work_date` | 変更前勤務日 | date |  |  |  |  |
| 4 | `previous_start_time` | 変更前開始時刻 | time |  |  |  |  |
| 5 | `previous_end_time` | 変更前終了時刻 | time |  |  |  |  |
| 6 | `operator_id` | 操作者 | bigint |  |  | FK→user |  |
| 7 | `shift_id` | 対象のシフト | bigint |  |  | FK→shift |  |
| 8 | `target_user_id` | 対象の従業員 | bigint |  |  | FK→user |  |
| 9 | `reschedule_request_id` | 根拠の申請 | bigint | ○ |  | FK→shift_reschedule_request |  |

**制約**

| 名前 | 種類 | 定義 |
| --- | --- | --- |
| `shift_change_history_pkey` | 主キー | `PRIMARY KEY (id)` |
| `shift_change_history_reschedule_request_id_key` | UNIQUE | `UNIQUE (reschedule_request_id)` |
| `shift_change_history_operator_id_f887d5a7_fk_user_id` | 外部キー | `FOREIGN KEY (operator_id) REFERENCES "user"(id) DEFERRABLE INITIALLY DEFERRED` — 親を消すとき: PROTECT (子があると親を消せない) |
| `shift_change_history_reschedule_request_i_82d5f1a2_fk_shift_res` | 外部キー | `FOREIGN KEY (reschedule_request_id) REFERENCES shift_reschedule_request(id) DEFERRABLE INITIALLY DEFERRED` — 親を消すとき: PROTECT (子があると親を消せない) |
| `shift_change_history_shift_id_ac3e735a_fk_shift_id` | 外部キー | `FOREIGN KEY (shift_id) REFERENCES shift(id) DEFERRABLE INITIALLY DEFERRED` — 親を消すとき: PROTECT (子があると親を消せない) |
| `shift_change_history_shift_matches` | 外部キー | `FOREIGN KEY (shift_id, target_user_id) REFERENCES shift(id, user_id)` — 親を消すとき: PROTECT (子があると親を消せない) |
| `shift_change_history_target_user_id_c9b48d9a_fk_user_id` | 外部キー | `FOREIGN KEY (target_user_id) REFERENCES "user"(id) DEFERRABLE INITIALLY DEFERRED` — 親を消すとき: PROTECT (子があると親を消せない) |

**索引** (制約が作るものを除く)

| 名前 | 種類 | 定義 |
| --- | --- | --- |
| `shift_change_history_operator_id_f887d5a7` | 索引 | `public.shift_change_history USING btree (operator_id)` |
| `shift_change_history_shift_id_ac3e735a` | 索引 | `public.shift_change_history USING btree (shift_id)` |
| `shift_change_history_target_user_id_c9b48d9a` | 索引 | `public.shift_change_history USING btree (target_user_id)` |

**トリガー**

| 名前 | 定義 |
| --- | --- |
| `shift_change_history_no_delete` | `BEFORE DELETE ON public.shift_change_history FOR EACH ROW EXECUTE FUNCTION kinchan_forbid_delete()` |

### `shift_deletion_history` (シフト削除履歴)

シフト削除履歴。削除した内容は写さず、シフトへの関連で読む (ADR-0054)。
操作日時は持たない。Shift.deleted_at と同じ値になるため。削除理由も持たない。

| # | 列 | 論理名 | 型 | NULL | 既定値 | キー | 備考 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `shift_id` | 削除したシフト | bigint |  |  | PK / FK→shift |  |
| 2 | `operator_id` | 操作者 | bigint |  |  | FK→user |  |
| 3 | `target_user_id` | 対象の従業員 | bigint |  |  | FK→user |  |

**制約**

| 名前 | 種類 | 定義 |
| --- | --- | --- |
| `shift_deletion_history_pkey` | 主キー | `PRIMARY KEY (shift_id)` |
| `shift_deletion_history_operator_id_452a54c9_fk_user_id` | 外部キー | `FOREIGN KEY (operator_id) REFERENCES "user"(id) DEFERRABLE INITIALLY DEFERRED` — 親を消すとき: PROTECT (子があると親を消せない) |
| `shift_deletion_history_shift_id_361ed204_fk_shift_id` | 外部キー | `FOREIGN KEY (shift_id) REFERENCES shift(id) DEFERRABLE INITIALLY DEFERRED` — 親を消すとき: PROTECT (子があると親を消せない) |
| `shift_deletion_history_shift_matches` | 外部キー | `FOREIGN KEY (shift_id, target_user_id) REFERENCES shift(id, user_id)` — 親を消すとき: PROTECT (子があると親を消せない) |
| `shift_deletion_history_target_user_id_1b3f0e86_fk_user_id` | 外部キー | `FOREIGN KEY (target_user_id) REFERENCES "user"(id) DEFERRABLE INITIALLY DEFERRED` — 親を消すとき: PROTECT (子があると親を消せない) |

**索引** (制約が作るものを除く)

| 名前 | 種類 | 定義 |
| --- | --- | --- |
| `shift_deletion_history_operator_id_452a54c9` | 索引 | `public.shift_deletion_history USING btree (operator_id)` |
| `shift_deletion_history_target_user_id_1b3f0e86` | 索引 | `public.shift_deletion_history USING btree (target_user_id)` |

**トリガー**

| 名前 | 定義 |
| --- | --- |
| `shift_deletion_history_no_delete` | `BEFORE DELETE ON public.shift_deletion_history FOR EACH ROW EXECUTE FUNCTION kinchan_forbid_delete()` |

