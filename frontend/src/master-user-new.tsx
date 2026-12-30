import { useState, type SubmitEvent } from 'react';
import { Dialog } from './dialog';
import { UserInfoFields, UserInfoSummary } from './user-info-fields';
import {
  findUserId,
  registerUser,
  userInfoError,
  type UserInfo,
} from './users';

const EMPTY: UserInfo = { name: '', username: '', password: '' };

/** マスタ管理者のユーザー登録画面 (UC-101)。 */
export function MasterUserNew({
  onRegistered,
}: {
  /** 登録したユーザーの ID を渡す。ID を取得できなければ null。 */
  onRegistered: (id: number | null) => void;
}) {
  const [info, setInfo] = useState(EMPTY);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function register() {
    setBusy(true);
    setError(null);
    const outcome = await registerUser(info);
    if (outcome.kind === 'submitted') {
      onRegistered(await findUserId(info.username));
      return;
    }
    setBusy(false);
    if (outcome.kind !== 'failed') setConfirming(false);
    setError(outcome.message);
  }

  const back = () => {
    if (busy) return;
    setError(null);
    setConfirming(false);
  };
  return (
    <div className="stack">
      <div role="status">{notice && <p className="card">{notice}</p>}</div>
      <form
        className="card stack"
        noValidate
        onSubmit={(event: SubmitEvent) => {
          event.preventDefault();
          setNotice(null);
          const message = userInfoError(info, true);
          setError(message);
          setConfirming(message === null);
        }}
      >
        <UserInfoFields
          info={info}
          passwordLabel="パスワード"
          passwordRequired
          disabled={busy}
          onChange={setInfo}
        />
        <p>
          氏名は1〜30文字、ユーザーIDは半角英数字と . _ - の4〜20文字、
          パスワードは英字と数字を含む8文字以上で入力してください。
        </p>
        <p className="form-error" role="alert">
          {!confirming && error}
        </p>
        <div className="dialog-actions">
          <button type="submit" className="btn btn-primary" disabled={busy}>
            内容を確認する
          </button>
        </div>
      </form>
      {confirming && (
        <Dialog title="ユーザーの登録確認" onClose={back}>
          <UserInfoSummary info={info} />
          <p className="form-error" role="alert">
            {error}
          </p>
          <div className="dialog-actions">
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => {
                back();
                setInfo(EMPTY);
                setNotice('ユーザーの登録をキャンセルしました。');
              }}
            >
              キャンセル
            </button>
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={back}
            >
              入力に戻る
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={() => void register()}
            >
              登録する
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
