# backend

勤怠管理システム Kinchan の backend。backend チームが管理する ([CODEOWNERS](../.github/CODEOWNERS))。

backend は API だけを提供し、画面は frontend が描画する (ADR-0071 ([#151](https://github.com/KIS18-GDS-Team7/Kinchan/pull/151)))。API の仕様は [`openapi.yaml`](openapi.yaml) に OpenAPI 3.1 で書く。この仕様が API の定義であり、backend はこの仕様を満たすように実装し、frontend はこの仕様が公開された時点で画面の作成に着手する ([#146](https://github.com/KIS18-GDS-Team7/Kinchan/issues/146))。

## ファイル

| ファイル | 内容 |
| --- | --- |
| `openapi.yaml` | API の仕様 |

## 仕様の書き方

- API の操作は、[設計クラス図](../docs/class/design-class-diagram-entity.puml)のエンティティの操作から抜き出す。操作の `description` に、対応する UC と、元のクラス図の操作を書く。
- タグは、元の操作を持つクラスの名前とする。
- クラス図の操作のうち、制御の中の検証や処理にだけ使うもの (`find_by_user_id`、`can_punch`、`is_consistent` など) は、API の操作にしない。
- 要求と応答の形、認証、エラーは TBD。

## 確かめ方

```sh
npx @redocly/cli lint backend/openapi.yaml
```
