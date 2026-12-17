# Kinchan フロントエンド技術仕様

Kinchan のフロントエンドは、フレームワークもビルド工程も使わない素の HTML・CSS・JavaScript の静的モックで、GitHub Pages で公開している。この文書は、本番実装に入る前に、現行モックの言語・構成・作法をチームの共通認識にするためのもの。

| 項目 | 内容 |
| --- | --- |
| ソースの場所 | `mock/`（`main` にはまだ `frontend/` `backend/` はない） |
| 作業ブランチ | `feat/frontend-mock`（PR #120） |
| 公開URL | https://kis18-gds-team7.github.io/Kinchan/frontend/ |
| 使い方・デモアカウント | [README.md](./README.md) |

## 使用言語と技術スタック

言語は HTML・CSS・JavaScript の3つだけで、npm パッケージやフレームワーク（React、Vue など）は使っていない。外部から読み込むのは Google Fonts の Noto Sans JP だけ。

| 分類 | 採用しているもの | 補足 |
| --- | --- | --- |
| マークアップ | HTML5 | `index.html` は `<div id="app"></div>` とスクリプト読み込みだけ。画面は JavaScript で描画する |
| スタイル | CSS（CSS カスタムプロパティ、メディアクエリ） | プリプロセッサ（Sass など）や CSS フレームワークは不使用 |
| スクリプト | JavaScript（ES2020 程度、`"use strict"`） | TypeScript・JSX・バンドラは不使用。ブラウザでそのまま動く |
| フォント | Noto Sans JP（Google Fonts、400〜700） | 唯一の外部読み込み |
| データ保持 | ブラウザのメモリ上の JavaScript オブジェクト | サーバー・DB・localStorage は不使用。再読み込みで初期状態に戻る |
| テスト | Node.js 標準の `node:test` と `node:assert/strict` | テストファイルは CommonJS（`.cjs`） |
| 公開 | GitHub Pages（`gh-pages` ブランチ） | ビルド工程なし。ファイルをそのまま配置 |

`model.js` `navigation.js` `calendar.js` は、ブラウザではグローバル変数（`KinchanModel` など）、Node.js では `module.exports` として読み込める形にしており、同じコードを画面とテストの両方で使っている。

## ファイル構成

| ファイル | 役割 |
| --- | --- |
| `index.html` | 土台。フォントと CSS、4つのスクリプトを読み込む。各ファイルに `?v=日付-内容` を付けてキャッシュを更新する |
| `app.js` | 画面の描画、クリック・フォーム処理、ダイアログ、画面遷移。UI の中心 |
| `model.js` | 初期データ、業務ルール（入力チェック・権限・重複判定・承認処理・通知）。DOM に触らない |
| `navigation.js` | 画面とURLの対応表、権限ごとのメニュー、表示できる画面の判定 |
| `calendar.js` | シフトのカレンダー表示用の日付計算 |
| `styles.css` | 全画面のスタイル。色・角丸・影は CSS 変数で定義 |
| `README.md` | デモアカウント、画面一覧、判断を記録した ADR へのリンク |
| `tests/*.test.cjs` | `model.js` `navigation.js` `calendar.js` と README のリンクを検証 |

業務ルールは `model.js`、画面の振る舞いは `app.js` に分けている。本番実装に移るときは、`model.js` のルールがバックエンドの仕様の下書きになる。

## アーキテクチャ

画面は `app.js` が HTML 文字列を組み立てて `#app` に描き、業務ルールは DOM に触れない `model.js` に分けている。URL のハッシュ（`#/emp/home` など）で画面を切り替える、サーバー不要のシングルページ構成。

```mermaid
flowchart TB
  hash["URL のハッシュ変更"] -- "hashchange → syncRoute()" --> app
  input["クリック・フォーム送信"] -- "data-action ごとの処理" --> app
  app["app.js（画面）<br>HTML 文字列で組み立てて描画<br>操作を受けて model を呼び、再描画"]
  app --> nav["navigation.js<br>画面と URL の対応表<br>権限ごとのメニュー・表示可否"]
  app --> model["model.js<br>初期データ・業務ルール<br>権限・入力チェック・通知"]
  app --> cal["calendar.js<br>シフトのカレンダーの日付計算"]
  tests["tests/*.test.cjs（node:test）"] -.-> nav
  tests -.-> model
  tests -.-> cal
```

- 画面遷移: `hashchange` で `syncRoute()` が `navigation.js` の `resolve()` に URL と利用者を渡し、権限のない画面ならその利用者のホームへ置き換えてから描画する。
- 状態管理: ログイン中の利用者、表示中の画面、開いているダイアログ、一覧の絞り込み条件などを `app.js` の `state` オブジェクト 1 つで持つ。変更のたびに `render()` で画面全体を描き直す。
- 操作: ボタンは `data-action` 属性を持ち、1 つのクリック処理が属性名で処理を振り分ける。フォームも同じく送信を 1 か所で受ける。
- 権限: 表示の可否は `navigation.js`、操作の可否は `model.js` がそれぞれ判定する。画面からボタンを隠すだけでなく、`model.js` 側でも実行時に権限を確かめる。

## 画面一覧とURL

ログイン画面と、従業員 9・勤怠管理者 8・マスタ管理者 6 の計 24 画面がある。URL はすべて `index.html#/...` の形で、権限のない画面のURLを開くとその利用者のホームへ遷移する。

| 権限 | 画面 | URL |
| --- | --- | --- |
| 共通 | ログイン | `#/login` |
| 従業員 | ホーム（打刻） | `#/emp/home` |
| 従業員 | 勤怠記録 | `#/emp/attendance` |
| 従業員 | シフト | `#/emp/shifts` |
| 従業員 | 勤怠修正申請一覧・入力 | `#/emp/corrections`、`#/emp/correction` |
| 従業員 | シフト日時変更申請一覧 | `#/emp/shift-change` |
| 従業員 | シフト希望一覧・提出 | `#/emp/hopes`、`#/emp/hope` |
| 従業員 | 通知 | `#/emp/notifications` |
| 勤怠管理者 | ホーム | `#/mgr/home` |
| 勤怠管理者 | シフト管理 | `#/mgr/shifts` |
| 勤怠管理者 | シフト希望・勤怠修正申請・シフト日時変更申請 | `#/mgr/hopes`、`#/mgr/corrections`、`#/mgr/shift-changes` |
| 勤怠管理者 | 勤務実態・勤怠修正 | `#/mgr/work`、`#/mgr/attendance` |
| 勤怠管理者 | 通知 | `#/mgr/notifications` |
| マスタ管理者 | ホーム | `#/adm/home` |
| マスタ管理者 | ユーザー一覧・登録・詳細 | `#/adm/users`、`#/adm/users-new`、`#/adm/user?id=` |
| マスタ管理者 | 所属一覧 | `#/adm/units` |
| マスタ管理者 | 通知 | `#/adm/notifications` |

デモアカウントは田中 陽菜（従業員）、鈴木 大輔（従業員・本日シフトなし）、佐藤 健一（＋勤怠管理者）、山本 恵子（＋マスタ管理者）の4人。各画面の項目は画面項目定義（`docs/screen-item-definition/`、Drive の「成果物 / 10画面項目定義」）に記載している。

## UI・スタイルの方針

従業員はスマホ向けの下部メニュー、管理者は PC 向けの左メニューという構成で、色・影・角丸は CSS 変数にまとめている。

- レイアウト: 従業員画面は最大幅 720px で中央に置き、下部メニューは「ホーム・勤怠・シフト・申請」の4項目。「申請」はドロップダウンで開く（ADR-0068）。勤怠管理者・マスタ管理者は左メニューで、最下部にログアウトを置く（ADR-0065）。
- ヘッダー: 画面名、「表示する画面」の切り替え（右上、ADR-0058）、通知、アカウントメニュー。
- レスポンシブ: メディアクエリの主な境目は 1050px・820px・480px。820px 以下では左メニューを隠し、「画面」のプルダウンで移動する。375px 幅で横にはみ出さないことを確認している。
- 色: 基調はティール（`--teal-600` #0f6e64）。文字 `--ink`、補助文字 `--muted`、罫線 `--line`、状態表示にオレンジ（未処理）と赤（却下・削除）。
- 共通部品: カード、一覧の行、表、ボタン（primary・secondary・ghost・danger）、ダイアログ、完了メッセージ（トースト）。各カードに対応する UC 番号を表示する。
- アクセシビリティ: 一覧の操作ボタンに `aria-label` を付け、動きを抑える設定（`prefers-reduced-motion`）に対応している。ダークモードは未対応。

## テストと品質確認

自動テストは Node.js 標準の `node:test` で 40 件あり、すべて成功している。追加のパッケージは不要。

```bash
node --test mock/tests/*.test.cjs
```

| テストファイル | 主な内容 |
| --- | --- |
| `model.test.cjs` | シフト登録・公開、申請の承認・却下、勤怠修正、通知、権限チェック |
| `navigation.test.cjs` | 権限ごとのメニュー、画面とURL、権限のない画面への遷移の拒否 |
| `unit-deletion.test.cjs` | 未使用の所属単位だけ削除できること（UC-110） |
| `user-list.test.cjs` | ユーザー一覧の検索と表示 |
| `calendar.test.cjs` | カレンダーの日付計算 |
| `date-validation.test.cjs` | 日付チェック。Safari（JavaScriptCore）でも通る形式かを含む |
| `documentation-links.test.cjs` | README のリンク先が実在し、作業ブランチ固定のURLがないこと |

画面（`app.js`）の自動テストはなく、変更のたびにブラウザで PC 幅と 375px 幅を手で確認している。PR を開くと Claude Code Review が自動でレビューする。

## 公開とデプロイ

公開モックは `gh-pages` ブランチの `frontend/` に `mock/` のファイルをコピーして push し、GitHub Pages が配信している。作業ブランチへの push だけでは公開版は変わらない。

1. `feat/frontend-mock` で修正し、テストを通して push する。
2. `index.html` の `?v=` を新しい値に更新する（ブラウザのキャッシュ対策）。
3. `gh-pages` の `frontend/` に変更したファイルをコピーして push する。README からリンクしている ADR や UC は `gh-pages` の `docs/` にも置く。
4. GitHub Actions の pages build and deployment が成功したら、公開 URL で反映を確認する。CDN のキャッシュで数十秒遅れることがある。

`gh-pages` には参考用の別モック（`generic/` `faithful/`）もあり、こちらは `build.sh` で別ブランチから再生成する。

## 開発ルール

リポジトリの `AGENTS.md` と `CONTRIBUTING.md` に従う。フロントエンドに関わる要点は次のとおり。

- ブランチ: `main` と `dev/` 配下には直接 push しない。作業ブランチは `feat/` `fix/` `docs/` `ci/` で始め、PR の base は `main`。
- PR: 1 PR 1 関心事。本文は PR テンプレートに従う。他チームの管轄（`frontend/` `backend/` `.github/` など）に触れたら明記する。
- コミット: メッセージは日本語、1行目に何をしたか。force push・ブランチ削除・タグ作成はしない。
- ADR: 画面構成などの設計判断は `docs/ADR/` に4桁連番で記録する。見出しは「タイトル・ステータス・背景・決定」の4つ。背景には誰の指示かではなく、変更前の課題と実現したいことを書く。モックの判断は現在 ADR-0055〜0068。
- 文書の書き方: システムの振る舞いは「表示する」のようにシステムの動作で書く（ADR-0002）。用語集にない語は持ち込まず、未定義なら TBD と書く（ADR-0003）。
- モックの範囲: 要件定義書・ユースケースにある機能だけを画面にし、TBD の条件や記載のない業務機能は追加しない。

## 制約と今後の課題

現行は画面と業務ルールを確かめるためのモックで、本番の認証・データ永続化・サーバー連携はない。

- データはブラウザのメモリだけで、再読み込みで初期状態に戻る。デモの日時は 2026-10-14 10:30 に固定している。
- ログインはデモ用で、パスワードは画面上のデータと照合するだけ。
- 前月分の勤怠修正申請の締切日、打刻漏れの自動判定時点、通知の既読など、ユースケースで TBD の条件は実装していない。
- 画面の自動テスト（E2E）とダークモードは未対応。
- 画面遷移図との整合は #127 で議論中。

本番実装に進むときにチームで決めること:

- [ ] `frontend/` でも素の JavaScript を続けるか、フレームワークを導入するか（未定）
- [ ] `backend/` との API の形と、`model.js` の業務ルールをどちら側で持つか
- [ ] 認証方式とセッション管理
- [ ] 画面の自動テストの道具
