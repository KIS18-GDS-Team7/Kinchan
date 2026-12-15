# backend

勤怠管理システム Kinchan の backend。backend チームが管理する ([CODEOWNERS](../.github/CODEOWNERS))。

backend は API だけを提供し、画面は frontend が描画する (ADR-0071 ([#151](https://github.com/KIS18-GDS-Team7/Kinchan/pull/151)))。API の仕様は [`openapi.yaml`](openapi.yaml) に OpenAPI 3.1 で書く ([ADR-0074](../docs/ADR/0074-api-spec-in-openapi-under-backend.md))。この仕様が API の定義であり、backend はこの仕様を満たすように実装し、frontend はこの仕様が公開された時点で画面の作成に着手する ([#146](https://github.com/KIS18-GDS-Team7/Kinchan/issues/146))。

## ファイル

| ファイル | 内容 |
| --- | --- |
| `openapi.yaml` | API の仕様 |

## 仕様の書き方

- API の操作は、制御の公開の操作である ([ADR-0051](../docs/ADR/0051-control-as-api-boundary-without-datamanager.md)、[ADR-0075](../docs/ADR/0075-derive-api-operations-from-control-requests.md))。[シーケンス図](../docs/sequence-diagram/src/)で画面が制御に送る要求を、API の操作にする。タグは制御の名前とする。
- 要求の形は、[詳細クラス図](../docs/class/design-class-diagram-entity.puml)のエンティティの操作に合わせる。プロパティの名前は、制御が呼ぶ操作の引数の名前とする。引数がオブジェクトのものは ID で渡し、操作するユーザーは渡さない (ADR-0051)。
- 詳細クラス図のエンティティの操作は、制御が中で呼ぶものである。そのまま API の操作にはしない。操作の `description` に、出典の UC とシーケンス図の要求の文面、制御が呼ぶ詳細クラス図の操作のうち状態を変えるものを書く。
- 列挙の値は、詳細クラス図の列挙のメンバーの名前と同じ大文字で書く (`CLOCK_IN` など)。DB に保存する値 ([テーブルレイアウト](../docs/table-layout/table-layout.md)) とも同じである ([ADR-0076](../docs/ADR/0076-upper-case-enum-values.md))。
- 保存せずに検証だけを行う要求、確認のための内容の要求、入力を始めるための要求は、API の操作にしない。状態を変える操作が、権限・対象・入力・状態を検査する (ADR-0075)。
- 要求を受け付けない場合は、状態コードと、理由を表す `code` を返す。操作ごとの `code` は、UC の Alt と事前条件から決めて、操作の `description` に挙げる。`message` は開発者が原因を調べるためのもので、画面にそのまま表示しない ([ADR-0078](../docs/ADR/0078-error-responses.md))。
- 取得の操作は、詳細クラス図のエンティティごとに置き、エンティティの属性を返す。画面ごとには置かない。複数のエンティティから制御が求める判定と集計は、別の取得の操作で、値だけを返す。一覧の条件は、詳細クラス図の検索の操作の引数と同じ名前で渡す ([ADR-0079](../docs/ADR/0079-fetch-operations-per-entity.md))。
- まだ書いていないものは、`openapi.yaml` の `info.description` に挙げる。

## 確かめ方

```sh
npx @redocly/cli lint backend/openapi.yaml
```
