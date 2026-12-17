# backend

勤怠管理システム Kinchan の backend。backend チームが管理する ([CODEOWNERS](../.github/CODEOWNERS))。

backend は API だけを提供し、画面は frontend が描画する (ADR-0071 ([#151](https://github.com/KIS18-GDS-Team7/Kinchan/pull/151)))。API の仕様は [`openapi.yaml`](openapi.yaml) に OpenAPI で書く ([ADR-0074](../docs/ADR/0074-api-spec-in-openapi-under-backend.md))。この仕様が API の定義であり、backend はこの仕様を満たすように実装し、frontend はこの仕様が公開された時点で画面の作成に着手する ([#146](https://github.com/KIS18-GDS-Team7/Kinchan/issues/146))。

## ファイル

| ファイル | 内容 |
| --- | --- |
| `openapi.yaml` | API の仕様 |

## 仕様の書き方

操作の決め方、値の書き方、応答とエラーの形、まだ決まっていないことは、`openapi.yaml` の `info.description` に書く。理由は次の ADR にある。

- [ADR-0075](../docs/ADR/0075-derive-api-operations-from-control-requests.md): 状態を変える操作の決め方
- [ADR-0076](../docs/ADR/0076-upper-case-enum-values.md): 列挙の値
- [ADR-0077](../docs/ADR/0077-name-user-id-username.md): ユーザーID の名前
- [ADR-0078](../docs/ADR/0078-error-responses.md): 要求を受け付けない場合の応答
- [ADR-0079](../docs/ADR/0079-fetch-operations-per-entity.md): 取得の操作
- [ADR-0083](../docs/ADR/0083-return-lists-without-pagination.md): 一覧をページに分けないこと
- [ADR-0084](../docs/ADR/0084-last-write-wins-on-concurrent-edits.md): 同じ対象を変える要求の上書き

## 確かめ方

```sh
npx @redocly/cli lint backend/openapi.yaml --skip-rule security-defined
```

認証の方式が決まるまで `security` を書かないので、`security-defined` の検査は外す。
