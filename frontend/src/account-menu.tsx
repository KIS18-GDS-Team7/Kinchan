import type { OrganizationUnit } from './api/generated/model';
import { NOTIFICATIONS, type CurrentUser, type View } from './navigation';
import { usePopup } from './use-popup';
import { rolesText } from './users';

/** アカウントメニューに表示する、ログインしているユーザーの項目。 */
export interface Account extends CurrentUser {
  username: string;
  organization_unit: OrganizationUnit | null;
}

/** 右上の氏名を押すと開くアカウントメニュー (ADR-0068)。 */
export function AccountMenu({ user, view }: { user: Account; view: View }) {
  const { open, setOpen, container } = usePopup();
  return (
    <div className="account-menu" ref={container}>
      <button
        type="button"
        className="profile-chip"
        aria-label={`${user.name}のアカウントメニュー`}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {user.name}
      </button>
      {open && (
        <div className="account-menu-content">
          <dl className="definition-list">
            <dt>ユーザーID</dt>
            <dd>{user.username}</dd>
            <dt>所属単位</dt>
            <dd>{user.organization_unit?.name ?? '未設定'}</dd>
            <dt>権限</dt>
            <dd>{rolesText(user)}</dd>
          </dl>
          <a
            className="topbar-link"
            href={`#${NOTIFICATIONS[view]}`}
            onClick={() => setOpen(false)}
          >
            通知
          </a>
          {/* ログアウトの API は、認証の方式が決まるまで無い */}
          <p>認証の方式が TBD のため、ログアウトは未実装です。</p>
        </div>
      )}
    </div>
  );
}
