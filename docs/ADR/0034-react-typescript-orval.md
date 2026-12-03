# フロントエンドを React + TypeScript と Orval に統一する

## ステータス

決定

## 背景

- frontend は Django backend が提供する API からデータを取得する。
- API の仕様と frontend の API client・型を個別に管理すると、backend の API と frontend の実装が食い違う可能性がある。
- Orval は OpenAPI 定義から TypeScript の API client と型を生成できるが、画面 component 自体は生成しない。
- frontend の画面構築と API 通信の責務を分け、backend の業務処理・検証・認証・権限判定を frontend で重複させない方針を定める必要がある。
- frontend のテストは単体テストに限定し、backend API との結合テストは行わない。

## 決定

- frontend は HTML・CSS・TypeScript を使い、React で画面を構築する。React component は JSX で記述する。配信する静的ファイルを Docker container に含めやすい構成にする。build 工程と依存 package の管理方法は TBD とする。
- [#120 のフロントエンドモック](https://github.com/KIS18-GDS-Team7/Kinchan/pull/120) を画面の構成、画面遷移、権限ごとの表示と操作、状態遷移、および責務分担の参考にする。
- `index.html` は読み込みの土台とし、`app.tsx` から React を起動する。画面と URL・メニューの対応は `navigation.ts`、DOM に依存しない日付計算は `calendar.ts`、共通の見た目は `styles.css` に分ける。
- 画面遷移と URL の対応は `navigation.ts` に集約する。#120 のモックでは URL hash を使う。画面描画は React の state から導出し、API 通信から分離する。操作は React の event handler で処理する。
- DOM に依存しないロジックは画面処理から分離する。
- Django backend が OpenAPI で定義する API を利用し、path、method、request / response の形式、エラー形式は OpenAPI 定義に従う。frontend で独自の API 仕様を作らない。
- API client と型は OpenAPI 定義から Orval で生成し、画面は生成された API client を利用する。生成物を手で編集せず、OpenAPI 定義の変更に合わせて再生成する。API 仕様を変更するときは、OpenAPI 定義と Django backend の実装を同じ変更で更新する。
- backend を業務処理、入力値の検証、認証・権限判定の正とする。frontend の入力チェックと表示制御だけで業務ルールや権限を保証しない。
- モックの `model.js` にある業務ルールは仕様検討の参考とし、本番のデータ取得や業務処理の代替にしない。本番のデータと業務処理は backend API を通じて扱う。
- frontend の完了条件は、設計段階で定めた挙動について単体テストが合格することとする。正常系、入力値の境界、エラー処理、権限に応じた表示・操作、画面の状態遷移を対象とする。
- 結合テストは行わず、API と backend の接続および入出力の検証は frontend のテスト対象外とする。
- 単体テストは `tests/` に置き、DOM に依存しない `navigation.ts`、`calendar.ts` などのロジックを中心に検証する。テストランナーとテストファイル形式は TBD とする。
