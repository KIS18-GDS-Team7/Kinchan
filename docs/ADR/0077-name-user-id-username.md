# ユーザーID の名前を `username` とし、`user_id` は `user` テーブルへの外部キーの名前としてだけ使う

## ステータス

決定

## 背景

- ユーザーは、ログインに使うユーザーID を持つ (UC-101・UC-301)。ユーザーID は変更できる (UC-102)。
- `user` テーブルの主キーは `id` (bigint の自動採番) である。ユーザーID は変更できるので、主キーにしない ([ADR-0070](./0070-primary-key-without-surrogate.md))。ユーザーは、`id` とユーザーID の 2 つの識別子を持つ。
- [詳細クラス図](../class/design-class-diagram-entity.puml) は、ユーザーID を `User.user_id : string` と書いていた。`create` `list_users` `update_profile` の引数と、`find_by_user_id` の名前にも `user_id` があった (2026/12/10 時点)。
- [テーブルレイアウト](../table-layout/table-layout.md) は、ユーザーID の列を `username` としている。Django の `AbstractUser` の `username` をそのまま使うためである。`user_id` は、`user` テーブルへの外部キーの列の名前で、7 つのテーブルにある (`master_data_manager` `attendance_manager` `notification` `attendance_record` `attendance_correction_request` `shift` `shift_preference`)。
- ユーザーの model は、`AbstractUser` を継承して作る (backend のコーディング規約の案、[#123](https://github.com/KIS18-GDS-Team7/Kinchan/pull/123))。`AbstractUser` は、ログインに使う識別子を `username` という field で持つ。Django は、外部キーの field `user` に対して列 `user_id` を作り、model にも `user_id` という属性を付ける。
- 詳細クラス図のとおりに実装すると、`user.user_id` はユーザーID (文字列)、`shift.user_id` は従業員の `id` (数値) になり、同じ名前が 2 つのものを指す。
- API にも、ユーザーID (UC-101・UC-102 の入力) と、従業員への参照 (UC-201 でシフトを登録する対象など) の両方が現れる。
- Django で、ユーザーの model に `user_id` という名前の field を置き、ログインに使えるかどうかは、確かめていない (2026/12/10 時点)。

## 決定

- ユーザーID の名前は `username` とする (PM、2026/12/10)。詳細クラス図の属性と操作の引数、DB の列、API の要求と応答のプロパティで、同じ名前を使う。
  - 詳細クラス図の `User.user_id` を `username` に、`find_by_user_id` を `find_by_username` に直す。`create` `list_users` `update_profile` の引数も `username` にする。
- `user_id` は、`user` テーブルへの外部キーの列の名前としてだけ使う。ユーザーID を指す名前には使わない。
- API の要求で従業員を指すプロパティの名前は、詳細クラス図の操作の引数の名前 (`user`) とし、値は従業員の `id` とする ([ADR-0075](./0075-derive-api-operations-from-control-requests.md))。応答での形は [ADR-0079](./0079-fetch-operations-per-entity.md) で決める。
- 日本語では、これまでどおり「ユーザーID」と書く。UC の記述と、詳細クラス図・テーブルレイアウトの日本語名は変えない。
- 次のことは、この ADR では決めない。
  - テーブルレイアウトの CHECK 制約の名前 `user_user_id_format` を変えるかどうか。
