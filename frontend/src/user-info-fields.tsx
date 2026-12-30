import type { UserInfo } from './users';

/** 氏名・ユーザーID・パスワードの入力欄。 */
export function UserInfoFields({
  info,
  passwordLabel,
  passwordRequired,
  disabled,
  onChange,
}: {
  info: UserInfo;
  passwordLabel: string;
  passwordRequired: boolean;
  disabled?: boolean;
  onChange: (info: UserInfo) => void;
}) {
  return (
    <>
      <label className="field">
        氏名
        <input
          type="text"
          required
          autoComplete="off"
          disabled={disabled}
          value={info.name}
          onChange={(event) => onChange({ ...info, name: event.target.value })}
        />
      </label>
      <label className="field">
        ユーザーID
        <input
          type="text"
          required
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          disabled={disabled}
          value={info.username}
          onChange={(event) =>
            onChange({ ...info, username: event.target.value })
          }
        />
      </label>
      <label className="field">
        {passwordLabel}
        <input
          type="password"
          required={passwordRequired}
          autoComplete="new-password"
          disabled={disabled}
          value={info.password}
          onChange={(event) =>
            onChange({ ...info, password: event.target.value })
          }
        />
      </label>
    </>
  );
}

/** 確認に表示するユーザー情報。パスワードは入力の有無だけを表示する。 */
export function UserInfoSummary({ info }: { info: UserInfo }) {
  return (
    <dl className="definition-list">
      <dt>氏名</dt>
      <dd>{info.name.trim()}</dd>
      <dt>ユーザーID</dt>
      <dd>{info.username}</dd>
      <dt>パスワード</dt>
      <dd>{info.password ? '入力済み' : '変更しない'}</dd>
    </dl>
  );
}
