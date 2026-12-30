import type { OrganizationUnit } from './api/generated/model';
import type { CurrentUser } from './navigation';
import { rolesText } from './users';

/** 従業員のメニュー画面。 */
export function EmployeeMenu({
  user,
  username,
  organizationUnit,
}: {
  user: CurrentUser;
  username: string;
  organizationUnit: OrganizationUnit | null;
}) {
  return (
    <section className="card">
      <h2>アカウント</h2>
      <dl className="definition-list">
        <dt>ユーザーID</dt>
        <dd>{username}</dd>
        <dt>所属単位</dt>
        <dd>{organizationUnit?.name ?? '未設定'}</dd>
        <dt>権限</dt>
        <dd>{rolesText(user)}</dd>
      </dl>
      <ul className="plain-list">
        <li>
          <a href="#/emp/notifications">通知</a>
        </li>
      </ul>
      {/* ログアウトの API は、認証の方式が決まるまで無い */}
      <p>認証の方式が TBD のため、ログアウトは未実装です。</p>
    </section>
  );
}
