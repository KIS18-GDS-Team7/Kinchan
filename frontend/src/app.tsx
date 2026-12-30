import { StrictMode, useEffect, useState, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import type { AttendanceStatus, OrganizationUnit } from './api/generated/model';
import { EmployeeAttendance } from './employee-attendance';
import { EmployeeCorrection } from './employee-correction';
import { EmployeeCorrections } from './employee-corrections';
import { EmployeeHome } from './employee-home';
import { EmployeeMenu } from './employee-menu';
import { EmployeeRequests } from './employee-requests';
import { EmployeeShiftChange } from './employee-shift-change';
import { EmployeeShiftPreferences } from './employee-shift-preferences';
import { EmployeeShifts } from './employee-shifts';
import { attendanceOrigin } from './managed-attendance';
import { ManagerAttendance } from './manager-attendance';
import { ManagerCorrections } from './manager-corrections';
import { ManagerHome } from './manager-home';
import { ManagerPreferences } from './manager-preferences';
import { ManagerShiftChanges } from './manager-shift-changes';
import { ManagerShifts } from './manager-shifts';
import { ManagerWork } from './manager-work';
import { MasterHome } from './master-home';
import { MasterUnits } from './master-units';
import { MasterUser } from './master-user';
import { MasterUserNew } from './master-user-new';
import { MasterUsers } from './master-users';
import {
  NOTIFICATIONS,
  resolve,
  SCREENS,
  type CurrentUser,
} from './navigation';
import { NotificationList } from './notification-list';
import { Shell } from './shell';
import './styles.css';
import { INITIAL_SEARCH } from './users';
import { initialWorkFilter } from './work';

// 認証の方式と、ログインしているユーザーの取得は API の仕様で TBD。
// 決まるまで、開発サーバーでだけ全画面を開ける仮のユーザーを使う。
const currentUser:
  | (CurrentUser & {
      id: number;
      username: string;
      organization_unit: OrganizationUnit | null;
      attendance_status: AttendanceStatus;
    })
  | null = import.meta.env.DEV
  ? {
      id: 1,
      username: 'dev.user',
      name: '開発用ユーザー',
      is_attendance_manager: true,
      is_master_data_manager: true,
      organization_unit: { id: 1, name: '開発用の所属単位' },
      attendance_status: 'OFF_DUTY',
    }
  : null;

function subscribeHash(onChange: () => void): () => void {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

function readHash(): string {
  return window.location.hash.slice(1);
}

function App() {
  const hash = useSyncExternalStore(subscribeHash, readHash);
  const { path, screen } = resolve(hash, currentUser);
  // ホームを離れて戻っても打刻後の値を表示するため、画面の外で持つ
  const [attendanceStatus, setAttendanceStatus] = useState<AttendanceStatus>(
    currentUser?.attendance_status ?? 'OFF_DUTY',
  );
  // 勤怠修正申請画面での結果を、移動先の一覧に表示するため、画面の外で持つ
  const [correctionNotice, setCorrectionNotice] = useState<string | null>(null);
  if (
    correctionNotice !== null &&
    screen !== SCREENS['/emp/correction'] &&
    screen !== SCREENS['/emp/corrections']
  ) {
    setCorrectionNotice(null);
  }
  // 勤怠修正画面とユーザー登録画面での結果を、移動先の画面に表示するため、画面の外で持つ
  const [moveNotice, setMoveNotice] = useState<{
    path: string;
    message: string;
  } | null>(null);
  if (moveNotice && screen !== SCREENS[moveNotice.path]) {
    setMoveNotice(null);
  }
  // 勤怠修正画面とユーザー詳細画面から戻っても同じ条件で表示するため、画面の外で持つ
  const [workFilter, setWorkFilter] = useState(() =>
    initialWorkFilter(new Date()),
  );
  const [userSearch, setUserSearch] = useState(INITIAL_SEARCH);

  useEffect(() => {
    if (hash !== path) window.history.replaceState(null, '', `#${path}`);
  }, [hash, path]);

  if (!currentUser || !screen) {
    return (
      <main className="content">
        <h1 className="page-title">ログイン</h1>
        <p className="card">認証の方式が TBD のため、この画面は未実装です。</p>
      </main>
    );
  }
  const params = new URLSearchParams(path.split('?')[1]);
  // 勤怠修正画面では、開いた画面のメニューを選択中にする (ADR-0067)
  let section = screen.section;
  let content = <p className="card">この画面は未実装です。</p>;
  if (screen === SCREENS['/emp/home']) {
    content = (
      <EmployeeHome
        organizationUnit={currentUser.organization_unit}
        attendanceStatus={attendanceStatus}
        onAttendanceStatusChange={setAttendanceStatus}
      />
    );
  } else if (screen === SCREENS['/emp/attendance']) {
    content = (
      <EmployeeAttendance
        hasOrganizationUnit={currentUser.organization_unit !== null}
      />
    );
  } else if (screen === SCREENS['/emp/menu']) {
    content = (
      <EmployeeMenu
        user={currentUser}
        username={currentUser.username}
        organizationUnit={currentUser.organization_unit}
      />
    );
  } else if (screen === SCREENS['/emp/requests']) {
    content = (
      <EmployeeRequests
        hasOrganizationUnit={currentUser.organization_unit !== null}
      />
    );
  } else if (screen === SCREENS['/emp/shifts']) {
    content = (
      <EmployeeShifts
        userId={currentUser.id}
        organizationUnit={currentUser.organization_unit}
      />
    );
  } else if (screen === SCREENS['/emp/correction']) {
    const date = params.get('date') ?? '';
    const requestId = params.get('request');
    content = (
      <EmployeeCorrection
        key={path}
        date={date}
        requestId={requestId === null ? null : Number(requestId)}
        hasOrganizationUnit={currentUser.organization_unit !== null}
        onComplete={(message) => {
          setCorrectionNotice(message);
          window.location.hash = '/emp/corrections';
        }}
      />
    );
  } else if (screen === SCREENS['/emp/corrections']) {
    content = (
      <EmployeeCorrections
        organizationUnit={currentUser.organization_unit}
        notice={correctionNotice}
        onNoticeChange={setCorrectionNotice}
      />
    );
  } else if (screen === SCREENS['/emp/shift-change']) {
    const shiftId = params.get('shift');
    content = (
      <EmployeeShiftChange
        user={currentUser}
        organizationUnit={currentUser.organization_unit}
        shiftId={shiftId === null ? null : Number(shiftId)}
      />
    );
  } else if (
    screen === SCREENS['/emp/hopes'] ||
    screen === SCREENS['/emp/hope']
  ) {
    const periodId = params.get('period');
    content = (
      <EmployeeShiftPreferences
        user={currentUser}
        organizationUnit={currentUser.organization_unit}
        entering={screen === SCREENS['/emp/hope']}
        periodId={periodId === null ? null : Number(periodId)}
      />
    );
  } else if (screen === SCREENS[NOTIFICATIONS[screen.view]]) {
    content = (
      <NotificationList
        key={path}
        user={currentUser}
        organizationUnit={currentUser.organization_unit}
      />
    );
  } else if (screen === SCREENS['/mgr/corrections']) {
    const requestId = params.get('request');
    content = (
      <ManagerCorrections
        key={path}
        userId={currentUser.id}
        initialNotice={moveNotice?.message ?? null}
        requestId={requestId === null ? null : Number(requestId)}
      />
    );
  } else if (screen === SCREENS['/mgr/attendance']) {
    const targetUserId = params.get('user');
    const from = attendanceOrigin(params.get('from'));
    section = SCREENS[`/mgr/${from}`]?.section ?? section;
    content = (
      <ManagerAttendance
        key={path}
        userId={currentUser.id}
        targetUserId={targetUserId === null ? null : Number(targetUserId)}
        date={params.get('date') ?? ''}
        from={from}
        onComplete={(message) => {
          // 先に移動する。移動の前に渡すと、移動先以外の画面として消される
          const origin = `/mgr/${from}`;
          window.location.hash = origin;
          setMoveNotice({ path: origin, message });
        }}
      />
    );
  } else if (screen === SCREENS['/adm/home']) {
    content = <MasterHome />;
  } else if (screen === SCREENS['/adm/users']) {
    content = (
      <MasterUsers
        search={userSearch}
        notice={moveNotice?.message ?? null}
        onSearchChange={setUserSearch}
      />
    );
  } else if (screen === SCREENS['/adm/users-new']) {
    content = (
      <MasterUserNew
        onRegistered={(id) => {
          const destination = id === null ? '/adm/users' : '/adm/user';
          window.location.hash =
            id === null ? destination : `${destination}?id=${id}`;
          setMoveNotice({
            path: destination,
            message: 'ユーザーを登録しました。',
          });
        }}
      />
    );
  } else if (screen === SCREENS['/adm/user']) {
    const targetId = params.get('id');
    content = (
      <MasterUser
        key={path}
        userId={targetId === null ? null : Number(targetId)}
        ownId={currentUser.id}
        initialNotice={moveNotice?.message ?? null}
      />
    );
  } else if (screen === SCREENS['/adm/units']) {
    content = <MasterUnits />;
  } else if (screen === SCREENS['/mgr/home']) {
    content = <ManagerHome />;
  } else if (screen === SCREENS['/mgr/shifts']) {
    content = <ManagerShifts />;
  } else if (screen === SCREENS['/mgr/work']) {
    content = (
      <ManagerWork
        filter={workFilter}
        onFilterChange={setWorkFilter}
        initialNotice={moveNotice?.message ?? null}
      />
    );
  } else if (screen === SCREENS['/mgr/hopes']) {
    const requestId = params.get('request');
    content = (
      <ManagerPreferences
        key={path}
        userId={currentUser.id}
        requestId={requestId === null ? null : Number(requestId)}
      />
    );
  } else if (screen === SCREENS['/mgr/shift-changes']) {
    const requestId = params.get('request');
    content = (
      <ManagerShiftChanges
        key={path}
        userId={currentUser.id}
        requestId={requestId === null ? null : Number(requestId)}
      />
    );
  }
  return (
    <Shell user={currentUser} screen={screen} section={section}>
      {content}
    </Shell>
  );
}

const root = document.getElementById('root');
if (!root) throw new Error('#root がありません。');
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
