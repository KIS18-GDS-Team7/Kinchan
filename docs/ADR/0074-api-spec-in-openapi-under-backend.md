# API の仕様を OpenAPI で `backend/openapi.yaml` に書き、パスを `/api/v1` の下に置く

## ステータス

決定

## 背景

- backend は API だけを提供し、画面は frontend が描画する (ADR-0071、[#151](https://github.com/KIS18-GDS-Team7/Kinchan/pull/151)、2026/12/10 時点で未マージ)。frontend は、制御の公開の操作を API として呼ぶ ([ADR-0051](./0051-control-as-api-boundary-without-datamanager.md))。
- ADR-0051 は、API の URL の付け方、HTTP のメソッド、認証の方式、応答に含める項目を「API の仕様で決める」とした。ADR-0071 は、API の仕様の記述形式を決めていない。API の仕様を書いた文書は、`main` に無い (2026/12/10 時点)。
- [#146](https://github.com/KIS18-GDS-Team7/Kinchan/issues/146) で、PM は、API の仕様を OpenAPI で公開・共有することを挙げ、ADR に記録するよう求めた (2026/12/02)。同じ Issue で、詳細設計の完了後の進め方を次のとおり挙げた (2026/12/03)。
  - backend は、OpenAPI の仕様を YAML で公開し、仕様を満たすように実装する。
  - frontend は、仕様が公開された時点で画面の作成に着手する。
  - platform は、frontend と backend の自動テストを、仕様をもとに整備する。
- frontend の方針の案 ([#140](https://github.com/KIS18-GDS-Team7/Kinchan/pull/140)) は、API client と型を OpenAPI の定義から Orval で生成し、path、method、要求と応答の形式は OpenAPI の定義に従うとしている (2026/12/10 時点)。
- `backend/` は `main` にまだ無い (2026/12/10 時点)。backend の `pyproject.toml` と `.python-version` は `backend/` に置くと決まっている ([ADR-0048](./0048-use-uv-and-ruff.md))。`.github/CODEOWNERS` は、`/backend/` を backend チームの管轄としている。
- パスに版を入れておくと、要求や応答の形を変えるときに、変える前の版と変えた後の版を並べて提供できる。

## 決定

- API の仕様は OpenAPI で書き、`backend/openapi.yaml` に置く (PM、2026/12/10)。形式は YAML とする (#146)。
- この仕様を API の定義とする。仕様を先に書いて公開し、backend は仕様を満たすように実装する。frontend は仕様に従って API を呼ぶ (#146)。
- 仕様は、`backend/openapi.yaml` を変更する PR で変える。`backend/` は backend チームの管轄である。
- 「仕様を先に書いて公開し」は、仕様を先に確定させることをいう。実装がある操作の仕様は、実装と同じ PR で変え、レビューでは `backend/openapi.yaml` の差分を先に確定させる。仕様だけを先にマージしない ([#157](https://github.com/KIS18-GDS-Team7/Kinchan/issues/157)、#140)。
- API のパスは `/api/v1` の下に置く (PM、2026/12/10)。
- ADR-0051 が「API の仕様で決める」とした URL の付け方、HTTP のメソッド、応答に含める項目は、`backend/openapi.yaml` に書く。
- 次のことは、この ADR では決めない。
  - API の操作の決め方。[ADR-0075](./0075-derive-api-operations-from-control-requests.md) で決める。
  - OpenAPI の版。`backend/openapi.yaml` は 3.1 で書き始めている。frontend の Orval (#140) と platform の自動テスト (#146) が読める版に合わせる。
  - `v1` の次の版を作る条件。
  - 認証の方式。
  - 要求を受け付けない場合の応答の形。[ADR-0078](./0078-error-responses.md) で決める。
  - 仕様と実装が合っていることを検査する方法。platform が整備する (#146)。
  - 仕様を読むための画面 (Swagger UI など) を公開するかどうか。
  - frontend の言語・フレームワーク・API client の作り方 (#140)。
