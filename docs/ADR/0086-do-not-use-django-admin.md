# Django admin は使わず、マスタ管理は Kinchan の画面から行う

## ステータス

決定

## 背景

- [ADR-0033](./0033-use-django-for-backend.md) は backend のフレームワークを Django にした。その理由の 1 つに、マスタ管理 (UC-101〜109) を Django admin で早い段階から動く形にできることを挙げている ([#121](https://github.com/KIS18-GDS-Team7/Kinchan/issues/121)、2026/11/11)。
- [ADR-0051](./0051-control-as-api-boundary-without-datamanager.md) は制御を API の境界とし、frontend は制御の公開の操作を呼び、操作の戻り値が API の応答になるとした。ADR-0071 ([#151](https://github.com/KIS18-GDS-Team7/Kinchan/pull/151)、2026/12/09 時点でレビュー中) は、backend は API だけを提供し、画面は frontend が描画することを決めた。
- [#147](https://github.com/KIS18-GDS-Team7/Kinchan/pull/147) で `managed_unit` を複合主キーにしたとき、Django admin について次のことが分かった (2026/12/03)。
  - 複合主キーの model は、admin に単独の画面として登録できない。`ImproperlyConfigured` で落ちる。
  - 親 (勤怠管理者) の画面の inline では、初回の追加は通る。しかし既存の行が 1 件でもある親の画面は、無変更の保存でも 500 になる (`JSONDecodeError`)。hidden の主キーが `(1, 1)` で描画され、POST 時に `CompositePrimaryKey.to_python` が `json.loads` するためである (Django 5.2.20・6.0.11・6.1.4 で確認)。代理キーと UNIQUE 制約では同じ手順が通る。
- 同じ #147 で、Django admin をそもそも使わない方針とした (2026/12/03)。挙がった理由は次の 3 つである。
  - admin の単独の一覧画面に当たる要件が無い。管理先の割り当ては UC-109、管理先を含む一覧と詳細の提示は UC-107 で扱い、どちらも Kinchan の画面である。
  - admin は制御 (ADR-0051) を通らない書き込み経路になる。履歴の記録と、UC-103・UC-104 が定める管理先を外す動きが素通りする。
  - inline は上記のとおり 2 回目の保存で落ちる。
- [ADR-0070](./0070-primary-key-without-surrogate.md) は、`managed_unit` の複合主キーの決定が「admin を書き込み経路にしないこと」を前提にすると 3 か所に書き、この方針そのものと理由は別の ADR で記録されるとした (#147)。
- ADR-0071 は、Django admin の扱いを「この ADR では決めない」として挙げた (#151)。
- backend のコーディング規約案 ([#123](https://github.com/KIS18-GDS-Team7/Kinchan/pull/123)) には、`### Django admin` の節、ファイル構成の `admin.py`、未決のチェックリスト項目「Django admin を UC の画面 (マスタ管理、UC-101〜109) として使うか」がある (2026/12/09 時点)。
- `django.contrib.admin` を `INSTALLED_APPS` から外した場合について、Django 6.1 と PostgreSQL 17 で次のことが分かった (2026/12/10)。
  - admin が作るテーブルは `django_admin_log` だけである。`auth_permission`・`django_content_type`・`django_session`・`user_groups`・`user_user_permissions` は auth・contenttypes・sessions のもので、admin を外しても残る。`createsuperuser` は `auth` のコマンドで残る。
  - `INSTALLED_APPS` と admin の URL の両方を外した状態で `manage.py check` が通る。URL を残して `INSTALLED_APPS` から外すと `LookupError: No installed app with label 'admin'` になり、`manage.py check` が通らない。
  - admin の URL を公開しなければ、`INSTALLED_APPS` に入れたままでも admin からの書き込みはできない。外す理由に挙がるのは、`urls.py` に 2 行足せば書き込み経路が戻ること、`django_admin_log` が無くなることである。外す代償は、開発中に DB の内容を読む手段が無くなることである。

## 決定

- Django admin は使わない。マスタ管理 (UC-101〜109) の画面は Kinchan の画面として作り、frontend が描画する (ADR-0071)。
- データの書き込みは、制御の公開の操作を通す (ADR-0051)。admin を書き込み経路にしない。
- admin の URL は公開しない。admin からの書き込みは、URL を公開しないことで防ぐ。
- ADR-0070 が前提とした「admin を書き込み経路にしない」方針は、この ADR で決定になる。`managed_unit` の複合主キーは代理キーに戻さない。
- ADR-0033 が Django を選んだ理由のうち、Django admin の分は無くなる。ADR-0033 の決定 (backend を Django にする) は変えない。ログイン・パスワードの変更、権限と管理先による絞り込み、ORM と migration、CSRF 対策・セッション・パスワードのハッシュ化、構成と書き方が規約で決まっていること、という理由が残るためである。ADR-0033 と ADR-0051 のファイルは書き換えない。
- #123 の `### Django admin` の節、`admin.py` の記述、チェックリストの項目「Django admin を UC の画面として使うか」は、この ADR に合わせて直す。
- 次のことは、この ADR では決めない。
  - `django.contrib.admin` を `INSTALLED_APPS` に入れるか。admin の URL を公開しなければ admin からの書き込みはできないので、入れたままにするか外すかは、この ADR では決めない。賛否は [#155](https://github.com/KIS18-GDS-Team7/Kinchan/pull/155) に書いた。
  - 開発中に DB の内容を読む手段。
  - マスタ管理の画面の構成とボタンの配置。画面設計で扱う。
