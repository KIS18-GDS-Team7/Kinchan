# コーディング規約 (frontend)

Kinchan の frontend の TypeScript / React / CSS コードの書き方を定める。技術構成と責務分担は [ADR-0034](../ADR/0034-react-typescript-orval.md) に従う。

## 基本方針

- TypeScript 全般は [Google TypeScript Style Guide](https://google.github.io/styleguide/tsguide.html) をベースとする。この文書には、同ガイドで決まっていないこと、プロジェクト固有の決まり、および特に徹底する事項を書く。同じ内容を両方に書くと、片方だけが更新されて食い違うため。
- 機械的に検査できる項目は formatter / linter で強制する。レビューは設計と挙動に集中させる。ツールと設定は TBD。
- Node.js、TypeScript、React のバージョンは TBD。
- 必要な修正箇所以外のファイルとコードを変更しない。既存の書き方、命名、構成を優先し、無関係なリファクタリングや整形を行わない。

## ファイル

- 文字コードは UTF-8、改行は LF とする。ファイルの末尾は改行 1 つで終える。
- `index.html` は読み込みの土台とし、`app.tsx` から React を起動する。
- 画面と URL・メニューの対応は `navigation.ts`、DOM に依存しない日付計算は `calendar.ts`、共通の見た目は `styles.css` に分ける。これらのファイル名と役割は [ADR-0034](../ADR/0034-react-typescript-orval.md) に従う。
- ディレクトリ構成、上記以外のファイル命名規則、build 工程、依存 package の管理方法は TBD。

## フォーマット

- 文字列のクォートはシングルクォート (`'`) に統一する。文字列の中に `'` を含む場合はダブルクォート (`"`) やテンプレートリテラルを使ってよい。
- インデント、改行、行の長さなどの詳細な書式は formatter に任せる。
- 複数行にわたる引数、配列、オブジェクトリテラルは、最後の要素の後ろにも `,` を付ける。要素を追加したときの差分が 1 行で済む。

  ```ts
  const values = [
    'a',
    'b',
  ];
  ```

## 命名

- 識別子は英語で書き、ローマ字と日本語の識別子は使わない。
- 用語集 (`docs/requirements/requirements.md` の 4 章) の語を識別子にするときの英語表記は TBD。同じ語に複数の英語表記が混在すると、検索で漏れが出るため、用語集で 1 つに決める。
- 用語集にない語を新たに持ち込まない。未定義の語は、画面名や機能名を確定するまで TBD とする。
- TypeScript と React の識別子の形式は Google TypeScript Style Guide に従う。用語集の英語表記と、ディレクトリ・ファイル名の規則が決まった場合はそれに従う。

## 型

- TypeScript の strict モードを有効にする。
- 値、引数、戻り値、画面の状態遷移がコード上で追えるよう、型を明示する。型情報を失わせる目的で `any` を使わない。
- backend の API の request / response の型には Orval が生成した型を使い、frontend で同じ API 型を重複して定義しない。

## コメント

- コメントと docstring は日本語で書く。
- コードから読み取れない理由だけをコメントにする。処理内容を説明するコメントは残さない。
- TODO を残す場合は対応する Issue 番号を付ける。
- コメントアウトしたコードを残さない。過去のコードは git の履歴で参照する。

## React

- 画面は React と TypeScript で構築し、React component は JSX で記述する。
- 画面描画は React の state から導出する。画面遷移と URL の対応は `navigation.ts` に集約する。URL hash を使う場合は [フロントエンドモックの方針](https://github.com/KIS18-GDS-Team7/Kinchan/pull/120) を参考にする。
- 操作は React の event handler で処理する。画面描画と API 通信を分離する。
- DOM に依存しないロジックは画面処理から分離し、単体テストから共用できる構成にする。
- ユーザー入力などの動的な値を HTML に出力するときは、HTML として解釈されない方法を使う。`dangerouslySetInnerHTML` は使わない。
- 操作要素には適切な accessible name を設定する。アニメーションは `prefers-reduced-motion` に対応する。
- 画面の構成、画面遷移、権限ごとの表示と操作、状態遷移、責務分担は [フロントエンドモックの方針](https://github.com/KIS18-GDS-Team7/Kinchan/pull/120) を参考にする。モックの `model.js` にある業務ルールは仕様検討の参考とし、本番の業務処理の代替にしない。

## CSS

- CSS custom properties で共通の色や寸法を管理し、media query で画面幅に対応する。
- CSS framework と CSS preprocessor は使わない。
- CSS のクラス名衝突防止方式は TBD。

## API と Orval

- frontend は Django backend が OpenAPI で定義する API を利用する。API の path、method、request / response の形式、エラー形式は OpenAPI 定義に従い、frontend で独自の API 仕様を作らない。
- API client と API の型は OpenAPI 定義から Orval で生成し、画面からは生成された API client を利用する。画面 component 自体は Orval で生成しない。
- Orval の生成物を手で編集しない。生成物を修正する必要がある場合は、OpenAPI 定義または Orval の設定を変更して再生成する。
- Orval の生成先ディレクトリは formatter / linter の検査対象から除外する。除外設定は生成物の出力先に合わせて行う。
- API 仕様を変更するときは、OpenAPI 定義と Django backend の実装を同じ変更で更新し、Orval の生成物も再生成する。
- OpenAPI 定義の配置場所、Orval の設定、生成物の出力先、生成コマンドは TBD。これらが決まるまでは、既存の設定と生成手順に従う。
- backend を業務処理、入力値の検証、認証・権限判定の正とする。frontend の入力チェックと表示制御だけで業務ルールや権限を保証しない。
- 本番のデータと業務処理は backend API を通じて扱う。モック内のデータや処理を本番のデータ取得や業務処理の代替にしない。

## テスト

- frontend のテストは単体テストとする。設計段階で定めた挙動について、正常系、入力値の境界、エラー処理、権限に応じた表示・操作、画面の状態遷移を検証する。
- backend API との結合テスト、および API と backend の接続・入出力の検証は frontend のテスト対象外とする。
- テストは `tests/` に置き、`navigation.ts`、`calendar.ts` など DOM に依存しないロジックを中心に検証する。
- テストランナーとテストファイル形式は TBD。

## 未決事項

- [ ] Node.js、TypeScript、React のバージョン
- [ ] formatter / linter の選定と設定 (ESLint + Prettier か Biome か)
- [ ] 用語集の語に対応する英語の識別子と、ディレクトリ構成・ファイル命名規則
- [ ] CSS のクラス名衝突防止方式
- [ ] テストの書き方とツール (Vitest、React Testing Library 等)
- [ ] frontend の構成に依存する規約 (ルーティング、API 通信、状態管理、認証の扱い)
- [ ] 日時の扱い (タイムゾーン変換やフォーマットに標準の `Intl` を使うかライブラリを使うか)
- [ ] CI での検査 (型チェック、lint、テスト)
- [ ] OpenAPI 定義の配置場所、Orval の設定、生成物の出力先、生成コマンド
