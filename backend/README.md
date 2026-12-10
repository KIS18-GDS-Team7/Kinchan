# backend

勤怠管理システム Kinchan の backend。backend チームが管理する ([CODEOWNERS](../.github/CODEOWNERS))。

backend は API だけを提供し、画面は frontend が描画する (ADR-0071 ([#151](https://github.com/KIS18-GDS-Team7/Kinchan/pull/151)))。API の仕様は [`openapi.yaml`](openapi.yaml) に OpenAPI 3.1 で書く。この仕様が API の定義であり、backend はこの仕様を満たすように実装し、frontend はこの仕様が公開された時点で画面の作成に着手する ([#146](https://github.com/KIS18-GDS-Team7/Kinchan/issues/146))。

## ファイル

| ファイル | 内容 |
| --- | --- |
| `openapi.yaml` | API の仕様 |

## 仕様の書き方

- 認証、CSRF、日付と時刻、名前、エラーの共通の決まりは、`openapi.yaml` の `info.description` に書く。
- API の操作は、シーケンス図の制御の公開の操作に当たる ([ADR-0051](../docs/ADR/0051-control-as-api-boundary-without-datamanager.md))。操作の `description` の 1 行目に、対応する UC と制御を書く。
- 操作の振る舞いは、UC のメインフロー・代替フロー・例外フロー・備考を出典にして書き、出典を括弧で添える。UC に定義が無いものは TBD と書く。
- UC に対応しない操作 (`GET /auth/csrf`、`GET /me`) は、置く理由を `description` に書く。
- プロパティの名前は設計クラス図の属性の名前に、列挙の値は設計クラス図の列挙型の値に揃える。

## 確かめ方

```sh
npx @redocly/cli lint backend/openapi.yaml
```

HTML で読むときは `npx @redocly/cli build-docs backend/openapi.yaml -o <出力先>.html` で書き出す。

## 進み具合

| 領域 | UC | 状態 |
| --- | --- | --- |
| ログイン・ログアウト | UC-301・302 | 記述済み |
| 打刻 | UC-304・312 | 記述済み |
| 勤怠記録・勤務実態 | UC-313・210・211 | 未着手 |
| 勤怠修正申請 | UC-306・310・314・207・208・209 | 未着手 |
| シフト | UC-201・202・203・216・308 | 未着手 |
| シフト希望 | UC-307・311・315・204・205・206・215 | 未着手 |
| シフト日時変更申請 | UC-309・316・318・212・213・214 | 未着手 |
| ユーザー・所属単位・管理先 | UC-101〜109 | 未着手 |
| 通知 | UC-317 | 未着手 |

## まだ決まっていないこと

- frontend と backend を別の origin から配信する場合は、CORS と Cookie の `SameSite` の設定が要る。配信元とデプロイ環境は platform が決める (#146)。
- 一覧の API のページ分割の要否と形。一覧を返す操作を書くときに決める。
