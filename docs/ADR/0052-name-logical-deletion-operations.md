# 論理削除の操作は delete() と名付けず、delete_<クラス名>() とする

## ステータス

決定

## 背景

- ユーザーの削除は論理削除である ([ADR-0013](./0013-logical-user-deletion.md))。設計クラス図 ([#143](https://github.com/KIS18-GDS-Team7/Kinchan/pull/143)) では、`User` と `Shift` が削除日時 `deleted_at` を持ち、行を消さずに削除済みを表す。シフトを論理削除にするかは未決である ([#144](https://github.com/KIS18-GDS-Team7/Kinchan/issues/144))。
- backend は Django で作る ([ADR-0033](./0033-use-django-for-backend.md))。Django の model は、インスタンスの行を DB から消す `delete()` を最初から持っている。
- エンティティの状態を変える操作は、エンティティのインスタンスの操作として書く ([ADR-0051](./0051-control-as-api-boundary-without-datamanager.md))。論理削除もその 1 つで、`deleted_at` に日時を入れる操作になる。
- 論理削除の操作を `delete()` と名付けると、Django の `delete()` と同じ名前になる。呼び出しを読んだだけでは、行を消すのか、削除済みにするのかが分からない。
- シフトを削除するときは、削除履歴に操作者を記録する (UC-203 備考 4)。操作者を引数で受け取るので、引数の形も Django の `delete()` と合わない。
- 設計クラス図では、`User` の操作を `delete_user()` とし、この名前にした理由を操作の説明に書いている (#143、2026/11/29)。同じ理由を、論理削除の操作ごとに繰り返し書くことになる。

## 決定

- 論理削除を行う操作は、`delete()` と名付けない。`delete_<クラス名>()` とする (#143 の作業中の会話、2026/11/29)。
  - `User` は `delete_user()` とする。
  - `Shift` は `delete_shift(operator : User)` とする。
- 設計クラス図では、この名前にした理由を操作ごとには書かない。理由はこの ADR を参照する。
- 次のことは、この ADR では決めない。
  - Django の `delete()` を呼べないようにするか、上書きするか。実装で決める。
  - シフトを論理削除にするか (#144)。物理削除に決まった場合も、削除履歴を記録する操作は要るので、`delete_shift` の名前は変えない。
  - 論理削除を `deleted_at` で表すこと自体の記録。
