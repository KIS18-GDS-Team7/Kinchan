# backend は API だけを提供し、画面は frontend が描画する

## ステータス

決定

## 背景

- [ADR-0033](./0033-use-django-for-backend.md) は backend を Django に決めた。frontend の構成 (SPA にして backend は API だけを提供するか、Django のテンプレートで画面を描画するか) は決めず、要件定義書 9 章の未決事項「PWA形式にしたい」とあわせて決めるとした ([#121](https://github.com/KIS18-GDS-Team7/Kinchan/issues/121)、2026/11/11)。
- [#136](https://github.com/KIS18-GDS-Team7/Kinchan/issues/136) (frontend のコーディング規約) は、規約より先に決めることとして、frontend の構成と、PWA にするかを挙げ、ADR に記録するよう求めた (2026/11/26)。
- #136 のコメントで、PM は Django (backend) が API だけを提供するとし、ADR は後で書くとした (2026/11/26)。この決定を記録した ADR は、2026/12/09 時点で `main` にも open の PR にも無い。
- [ADR-0051](./0051-control-as-api-boundary-without-datamanager.md) は、「backend は API だけを提供する見込みである」ことを背景に、制御を API の境界とした ([#143](https://github.com/KIS18-GDS-Team7/Kinchan/pull/143) の作業中の会話、2026/11/29)。frontend は制御の公開の操作を呼び、操作の戻り値が API の応答になる。
- frontend チームのモック ([#120](https://github.com/KIS18-GDS-Team7/Kinchan/pull/120)) は、backend との通信を持たない静的ファイルで、GitHub Pages で公開されている (2026/12/09 時点)。draft の [#140](https://github.com/KIS18-GDS-Team7/Kinchan/pull/140) は、frontend が Django backend の提供する API からデータを取得する前提で書かれている (2026/12/09 時点)。
- [#146](https://github.com/KIS18-GDS-Team7/Kinchan/issues/146) は、詳細設計の完了後の進め方として、backend が API の仕様を先に公開し、frontend はその公開後に画面の作成に着手することを挙げている (2026/12/03)。
- draft の [#123](https://github.com/KIS18-GDS-Team7/Kinchan/pull/123) にある backend の規約は、view と template の規約を、frontend の構成の決定後に追記するとして保留している (2026/12/09 時点)。
- 要件定義書 9 章に、未決事項として「frontend の構成を決める」と「PWA形式にしたい」が残っている (2026/12/09 時点)。

## 決定

- ADR-0033 が挙げた 2 つの構成のうち、backend は API だけを提供する構成とする。Django のテンプレートでは画面を描画しない (#136、PM、2026/11/26)。
- 画面の描画は frontend が行う。frontend は、ADR-0051 が API の境界とした制御の公開の操作を、API として呼ぶ。
- PWA にするかどうかは、この ADR では決めない。要件定義書 9 章の未決事項「PWA形式にしたい」のまま残す (PM、2026/12/09)。
  - ADR-0033 は frontend の構成を PWA とあわせて決めるとしていたが、PWA を切り離して先に決める。
  - PWA は frontend の配信の形に関わるもので、backend が API だけを提供する構成のまま、採用する・しないのどちらにも決められるためである。
- ADR-0033 と ADR-0051 が「この ADR では決めない」とした frontend の構成のうち、この ADR が決めた範囲 (backend が API だけを提供し、画面を frontend が描画すること) は、この ADR を正とする。ADR-0033 と ADR-0051 のファイルは書き換えない。
  - ADR-0051 が背景に書いた「API だけを提供する見込み」は、この ADR で決定になる。
- 次のことは、この ADR では決めない。
  - PWA にするか。
  - frontend の言語・フレームワーク・API client の作り方。#140 (draft) と #146 で検討中である。
  - API の仕様の記述形式と、詳細設計後の各チームの進め方 (#146)。
  - API の URL の付け方、HTTP のメソッド、認証の方式、応答に含める項目。ADR-0051 が API の仕様で決めるとしたものである。
  - Django admin の扱い。[ADR-0070](./0070-primary-key-without-surrogate.md) が「別の ADR で記録される」とした方針である ([#147](https://github.com/KIS18-GDS-Team7/Kinchan/pull/147))。
  - frontend の静的ファイルをどこから配信するか、デプロイ環境。デプロイ環境 (Prod・dev/stg) の方針は platform が決める (#146)。
