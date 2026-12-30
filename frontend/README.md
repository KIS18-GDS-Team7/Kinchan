# frontend

Kinchan の frontend。React と TypeScript で画面を構築し、API client は Orval で生成する。

## 準備

Node.js 24 を使う。

```bash
npm ci
```

## コマンド

| コマンド            | 内容                                                                            |
| ------------------- | ------------------------------------------------------------------------------- |
| `npm run dev`       | 開発サーバーを起動する。`/api` は `http://localhost:8000` の backend に中継する |
| `npm run build`     | 型検査をして `dist/` に静的ファイルを出力する                                   |
| `npm run generate`  | `../backend/openapi.yaml` から API client と型を生成する                        |
| `npm run typecheck` | 型検査をする                                                                    |
| `npm run lint`      | ESLint で検査する                                                               |
| `npm run format`    | Prettier で整形する                                                             |
| `npm test`          | 単体テストを実行する                                                            |

## 構成

| パス                                 | 内容                                                                     |
| ------------------------------------ | ------------------------------------------------------------------------ |
| `src/app.tsx`                        | React の起動と、URL hash に応じた画面の表示                              |
| `src/navigation.ts`                  | 画面と URL・メニュー・権限の対応                                         |
| `src/shell.tsx`                      | 全画面で共通の枠                                                         |
| `src/employee-home.tsx`              | 従業員のホーム画面 (打刻)                                                |
| `src/employee-attendance.tsx`        | 従業員の勤怠記録画面                                                     |
| `src/attendance.ts`                  | 勤怠記録の API の呼び出しと、日ごとの組み立て                            |
| `src/employee-correction.tsx`        | 従業員の勤怠修正申請画面                                                 |
| `src/correction.ts`                  | 勤怠修正申請の入力の検査と、API の呼び出し                               |
| `src/account-menu.tsx`               | 右上の氏名を押すと開くアカウントメニュー                                 |
| `src/employee-request-links.tsx`     | 従業員の「申請」のドロップダウンの内容                                   |
| `src/use-popup.ts`                   | 押すと開く表示の開閉                                                     |
| `src/employee-summary.ts`            | 自分の未処理の申請の件数の取得                                           |
| `src/employee-corrections.tsx`       | 従業員の勤怠修正申請一覧画面 (取り下げを含む)                            |
| `src/correction-list.ts`             | 勤怠修正申請の一覧・詳細・取り下げの API の呼び出し                      |
| `src/employee-shifts.tsx`            | 従業員のシフト画面                                                       |
| `src/shifts.ts`                      | シフトと対象期間の API の呼び出し                                        |
| `src/employee-shift-change.tsx`      | 従業員のシフト日時変更申請一覧画面 (申請の入力と取り下げを含む)          |
| `src/shift-change.ts`                | シフト日時変更申請の入力の検査と、API の呼び出し                         |
| `src/filter-form.tsx`                | 申請の一覧で共通の、条件の入力フォーム                                   |
| `src/request-filter.ts`              | 申請の一覧で共通の、条件の検査                                           |
| `src/request-dialog.tsx`             | 申請の詳細と、取り下げの確認で共通のダイアログ                           |
| `src/withdraw.ts`                    | 申請の取り下げで共通の、結果の扱い                                       |
| `src/employee-shift-preferences.tsx` | 従業員のシフト希望一覧画面 (取り下げを含む) と、シフト希望提出画面の表示 |
| `src/preference-form.tsx`            | シフト希望の入力フォーム                                                 |
| `src/shift-preference.ts`            | シフト希望の入力の検査と、API の呼び出し                                 |
| `src/manager-home.tsx`               | 勤怠管理者のホーム画面                                                   |
| `src/manager-summary.ts`             | 勤怠管理者のホーム画面に表示する件数・警告・勤務状況の取得               |
| `src/use-loaded.ts`                  | 画面を開いたときに 1 回だけ取得する hook                                 |
| `src/manager-corrections.tsx`        | 勤怠管理者の勤怠修正申請画面 (承認と却下を含む)                          |
| `src/manager-attendance.tsx`         | 勤怠管理者の勤怠修正画面と、修正する従業員と対象日の指定                 |
| `src/managed-attendance.ts`          | 管理先の従業員の勤怠記録の取得と修正                                     |
| `src/manager-shifts.tsx`             | 勤怠管理者のシフト管理画面 (シフト表と一覧)                              |
| `src/shift-form.tsx`                 | シフトの登録と変更の入力と確認のダイアログ                               |
| `src/managed-shift-dialog.tsx`       | 管理先のシフトの詳細と、削除の確認のダイアログ                           |
| `src/publish-dialog.tsx`             | シフトの公開の確認のダイアログ                                           |
| `src/period-registration.tsx`        | 対象期間と受付期間の登録のダイアログ                                     |
| `src/shift-periods.ts`               | 対象期間と受付期間の登録と、シフトの公開                                 |
| `src/roster.ts`                      | シフト表の組み立てと、シフトの登録・変更・削除                           |
| `src/manager-work.tsx`               | 勤怠管理者の勤務実態画面 (CSV の出力を含む)                              |
| `src/work.ts`                        | 管理先の従業員の勤務実態の取得と、CSV の組み立て                         |
| `src/managed-user-fields.tsx`        | 管理先・従業員・削除済みを含めるかの入力欄                               |
| `src/correction-form.tsx`            | 勤怠修正申請と勤怠修正で共通の、修正後の打刻と理由の入力フォーム         |
| `src/correction-histories.tsx`       | 勤怠記録の修正履歴の一覧                                                 |
| `src/managed-corrections.ts`         | 管理先の従業員の勤怠修正申請の取得、承認、却下                           |
| `src/manager-shift-changes.tsx`      | 勤怠管理者のシフト日時変更申請画面 (承認と却下を含む)                    |
| `src/managed-shift-changes.ts`       | 管理先の従業員のシフト日時変更申請の取得、承認、却下                     |
| `src/manager-preferences.tsx`        | 勤怠管理者のシフト希望画面 (承認と却下を含む)                            |
| `src/managed-preferences.ts`         | 管理先の従業員のシフト希望の取得、承認、却下                             |
| `src/managed-shifts.ts`              | 管理先のシフトの表記と、シフトの重複を伴う承認で共通の処理               |
| `src/managed-requests.tsx`           | 管理先の申請の画面で共通の、条件・一覧・詳細の表示                       |
| `src/managed-filter-form.tsx`        | 管理先の申請の一覧で共通の、条件の入力フォーム                           |
| `src/managed.ts`                     | 管理先と従業員の取得と、管理先の申請の一覧の条件                         |
| `src/decision-dialog.tsx`            | 管理先の申請の詳細と、承認・却下の確認で共通のダイアログ                 |
| `src/decision.ts`                    | 申請の承認・却下で共通の、結果の扱いと却下理由の定型文                   |
| `src/master-home.tsx`                | マスタ管理者のホーム画面                                                 |
| `src/master-users.tsx`               | マスタ管理者のユーザー一覧画面                                           |
| `src/master-user-new.tsx`            | マスタ管理者のユーザー登録画面                                           |
| `src/master-user.tsx`                | マスタ管理者のユーザー詳細画面                                           |
| `src/user-dialogs.tsx`               | ユーザー情報・権限・所属・管理先の変更と、削除のダイアログ               |
| `src/user-info-fields.tsx`           | 氏名・ユーザーID・パスワードの入力欄と、確認の表示                       |
| `src/users.ts`                       | ユーザーの取得、入力の検査、登録・変更・削除                             |
| `src/master-units.tsx`               | マスタ管理者の所属一覧画面 (所属単位の登録を含む)                        |
| `src/units.ts`                       | 所属単位の取得と登録                                                     |
| `src/submit-dialog.tsx`              | 入力、確認、保存の順に進むダイアログ                                     |
| `src/submission.ts`                  | 保存の結果の扱い                                                         |
| `src/notification-list.tsx`          | 通知画面 (従業員・勤怠管理者・マスタ管理者で共通)                        |
| `src/notifications.ts`               | 通知と、通知に関連する対象の取得                                         |
| `src/period-select.tsx`              | 対象期間のプルダウン                                                     |
| `src/punch-list.tsx`                 | 共通の打刻の一覧                                                         |
| `src/dialog.tsx`                     | 共通のダイアログ                                                         |
| `src/punch.ts`                       | 打刻の規則と、打刻の API の呼び出し                                      |
| `src/calendar.ts`                    | DOM に依存しない日付計算                                                 |
| `src/styles.css`                     | 共通の見た目                                                             |
| `src/api/generated/`                 | Orval の生成物。手で編集しない                                           |
| `tests/`                             | 単体テスト                                                               |

`backend/openapi.yaml` が変わったら `npm run generate` を実行し、生成物も同じ PR に含める。

## TBD

- 認証の方式と、ログインしているユーザーの取得。決まるまで、開発サーバーでは `src/app.tsx` の仮のユーザーで全画面を開ける。勤務ステータスの初期値も仮の「退勤中」で、画面を読み込み直すと戻る。build したものはログイン画面だけを表示する。
