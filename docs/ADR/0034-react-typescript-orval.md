# フロントエンドを React + TypeScript と Orval に統一する

## ステータス

決定

## 背景

- frontend は Django backend が提供する API からデータを取得する。
- API の仕様と frontend の API client・型を個別に管理すると、backend の API と frontend の実装が食い違う可能性がある。
- Orval は OpenAPI 定義から TypeScript の API client と型を生成できるが、画面 component 自体は生成しない。

## 決定

- frontend の画面は React + TypeScript で実装する。
- API client と型は Django backend の OpenAPI 定義から Orval で生成し、画面は生成された API client を利用する。
- Orval の生成物は手で編集せず、OpenAPI 定義の変更に合わせて再生成する。
