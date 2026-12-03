# コーディング規約 (frontend)

Kinchan の frontend コードの書き方と、frontend の変更で守る作業手順を定める。

## 作業を始める前

- ブランチと PR の運用は [AGENTS.md](../../AGENTS.md) の「ブランチと PR」に従う。

## コードの変更

- 必要な修正箇所以外のファイルとコードを変更しない。既存の書き方、命名、構成を優先し、無関係なリファクタリングや整形を行わない。
- 型は作業開始時から明示し、未完成でも値、引数、戻り値、画面の状態遷移がコード上で追える状態にする。
- コードから読み取れない理由だけをコメントにする。処理内容を説明するコメントや、将来削除することを前提としたコメントアウトしたコードは残さない。
- TODO を残す場合は対応する Issue 番号を付ける。
- 識別子は英語で書き、ローマ字と日本語の識別子は使わない。コメントと docstring は日本語で書く。
- 用語集 (`docs/requirements/requirements.md` の 4 章) の語を識別子にするときの英語表記は TBD。同じ語に複数の英語表記が混在すると、検索で漏れが出るため、用語集で 1 つに決める。
- 用語集 (`docs/requirements/requirements.md` の 4 章) にない語を新たに持ち込まない。未定義の語は、画面名や機能名を確定するまで TBD とする。
- コードとドキュメントで同じ機能名を使う。画面の構成やボタン配置は画面設計で扱い、要件定義書に画面構成を書かない。
- 設計判断をした場合は ADR を追加する。形式は `docs/ADR/0001-record-ADR.md` に従い、見出しは `# タイトル` `## ステータス` `## 背景` `## 決定` の 4 つだけとする。

## 技術構成と責務分担

- frontend は HTML・CSS・JavaScript を使い、React で画面を構築する。静的な画面に適した構成とし、配信する静的ファイルを Docker container に含めやすくする。JavaScript はチーム全員が扱える技術である。
- React の具体的な記述方式と導入方法 (JSX、build 工程、依存 package の管理方法など) は TBD とする。
- JavaScript は ES2020 相当を基準とし、各スクリプトで `"use strict"` を使う。CSS は CSS custom properties で共通の色や寸法を管理し、media query で画面幅に対応する。CSS framework や preprocessor は使わない。
- [#120 のフロントエンドモック](https://github.com/KIS18-GDS-Team7/Kinchan/pull/120) を画面の構成、画面遷移、権限ごとの表示と操作、状態遷移、および責務分担の参考にする。
- `index.html` は読み込みの土台とし、`app.js` から React を起動する。画面と URL・メニューの対応は `navigation.js`、DOM に依存しない日付計算は `calendar.js`、共通の見た目は `styles.css` に分ける。画面描画は React の state から導出し、API 通信は画面描画から分離する。
- 画面遷移と URL の対応は `navigation.js` に集約する。#120 のモックでは URL hash を使う。React の event handler で操作を処理し、画面からボタンを隠す処理は認可の代わりにしない。
- DOM に依存しないロジックは画面処理から分離し、ブラウザーと Node.js のテストから共用できる構成にする。
- モックの `model.js` にある業務ルールは仕様検討の参考とし、本番の業務ルールと認証・権限の最終判定は Django backend を正とする。frontend の入力チェックと表示制御だけで権限を保証しない。
- ユーザー入力など動的な値を HTML に出力するときは、HTML として解釈されない方法を使う。React では `dangerouslySetInnerHTML` を使わない。
- 操作要素には適切な accessible name を設定する。アニメーションは `prefers-reduced-motion` に対応する。

## API

- 本番のフロントエンドは Django backend が OpenAPI で定義する API を利用する。API の path、method、request / response の形式、エラー形式は OpenAPI の定義に従い、フロントエンドで独自の仕様を作らない。
- API の仕様を変更するときは、OpenAPI 定義と Django backend の実装を同じ変更で更新する。
- モック内のデータや処理は画面・操作の参考であり、本番のデータ取得や業務処理の代替にしない。本番のデータと業務処理は backend API を通じて扱う。

## テスト

- 完了条件は、設計段階で定めた挙動について単体テストが合格することとする。テスト対象には正常系、入力値の境界、エラー処理、権限、画面の状態遷移を含める。
- 結合テストは行わない。データと業務処理は backend API を通じて扱うため、API と backend の接続および入出力の検証は frontend のテスト対象外とする。
- 設計段階で定めた排他処理などの並行実行時の挙動も、該当するテストが合格することを完了条件に含める。
- DOM に依存しない JavaScript のロジックは Node.js 標準の `node:test` と `node:assert/strict` でテストし、テストファイルは `.test.cjs` とする。日付計算、画面遷移、入力検証などを対象にする。
- テストは `tests/` に置き、`model.js`、`navigation.js`、`calendar.js` など DOM に依存しない処理を中心に検証する。

## コミットと PR

- コミットメッセージは日本語で、1 行目に何をしたかを書く。
- PR 本文は `.github/pull_request_template.md` に従う。
- 自分の PR は承認できない。承認や再レビューが必要な場合は、メンバーに依頼する。
- `main` と `dev/**` への PR は、作者以外の承認が 1 件以上必要。
- `frontend/**` を変更する PR では frontend チームの承認が必要。
- 複数チームの管轄に触れる場合は、PR の概要にその旨を書く。承認後に push すると承認が無効になるため、再度レビューを依頼する。
- `docs/` の変更内容は、システムの動作で書く ADR-0002 と、定義済みの語だけを使う ADR-0003 に適合させる。
- 設計判断を含む場合は ADR を追加する。

## 触らないもの

- `.github/rulesets/`、`.github/CODEOWNERS`、`.github/workflows/` は変更しない。変更が必要な場合は提案に留め、platform チームのレビューを受ける。
- `review/*`、`approved/*` タグと GitHub Release は変更しない。
- `.asta`、`.png` などのバイナリは手で編集しない。
- AGENTS.md、CONTRIBUTING.md はこの規約のために変更しない。
