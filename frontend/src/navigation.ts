export type View = 'employee' | 'attendanceManager' | 'masterDataManager';

/** 画面の表示を決めるのに使う、ログインしているユーザーの項目。名前は API の `User` に合わせる。 */
export interface CurrentUser {
  name: string;
  is_attendance_manager: boolean;
  is_master_data_manager: boolean;
}

export interface Screen {
  view: View;
  title: string;
  section: string;
}

export interface MenuItem {
  section: string;
  label: string;
  icon: string;
  /** 複数ある場合は、画面へ移動せずドロップダウンで移動先を選ぶ。 */
  paths: string[];
}

export interface Destination {
  path: string;
  /** ログインしていない場合は null。 */
  screen: Screen | null;
}

export const LOGIN_PATH = '/login';
export const MENU_PATH = '/emp/menu';

export const SCREENS: Readonly<Record<string, Screen>> = {
  '/emp/home': { view: 'employee', title: 'ホーム', section: 'home' },
  '/emp/attendance': {
    view: 'employee',
    title: '勤怠記録',
    section: 'attendance',
  },
  '/emp/shifts': { view: 'employee', title: 'シフト', section: 'shifts' },
  '/emp/requests': { view: 'employee', title: '申請', section: 'requests' },
  '/emp/corrections': {
    view: 'employee',
    title: '勤怠修正申請一覧',
    section: 'requests',
  },
  '/emp/correction': {
    view: 'employee',
    title: '勤怠修正申請',
    section: 'requests',
  },
  '/emp/shift-change': {
    view: 'employee',
    title: 'シフト日時変更申請一覧',
    section: 'requests',
  },
  '/emp/hopes': {
    view: 'employee',
    title: 'シフト希望一覧',
    section: 'requests',
  },
  '/emp/hope': {
    view: 'employee',
    title: 'シフト希望提出',
    section: 'requests',
  },
  '/emp/notifications': { view: 'employee', title: '通知', section: 'home' },
  // メニューには無い画面なので、どのメニューも選択中にしない
  '/emp/menu': { view: 'employee', title: 'メニュー', section: 'menu' },
  '/mgr/home': { view: 'attendanceManager', title: 'ホーム', section: 'home' },
  '/mgr/shifts': {
    view: 'attendanceManager',
    title: 'シフト管理',
    section: 'shifts',
  },
  '/mgr/hopes': {
    view: 'attendanceManager',
    title: 'シフト希望',
    section: 'hopes',
  },
  '/mgr/corrections': {
    view: 'attendanceManager',
    title: '勤怠修正申請',
    section: 'corrections',
  },
  '/mgr/shift-changes': {
    view: 'attendanceManager',
    title: 'シフト日時変更申請',
    section: 'changes',
  },
  '/mgr/work': {
    view: 'attendanceManager',
    title: '勤務実態',
    section: 'work',
  },
  '/mgr/attendance': {
    view: 'attendanceManager',
    title: '勤怠修正',
    section: 'corrections',
  },
  '/mgr/notifications': {
    view: 'attendanceManager',
    title: '通知',
    section: 'home',
  },
  '/adm/home': { view: 'masterDataManager', title: 'ホーム', section: 'home' },
  '/adm/users': {
    view: 'masterDataManager',
    title: 'ユーザー一覧',
    section: 'users',
  },
  '/adm/users-new': {
    view: 'masterDataManager',
    title: 'ユーザー登録',
    section: 'new',
  },
  '/adm/units': {
    view: 'masterDataManager',
    title: '所属一覧',
    section: 'units',
  },
  '/adm/user': {
    view: 'masterDataManager',
    title: 'ユーザー詳細',
    section: 'users',
  },
  '/adm/notifications': {
    view: 'masterDataManager',
    title: '通知',
    section: 'home',
  },
};

export const MENUS: Readonly<Record<View, MenuItem[]>> = {
  employee: [
    { section: 'home', label: 'ホーム', icon: '⌂', paths: ['/emp/home'] },
    {
      section: 'attendance',
      label: '勤怠',
      icon: '◫',
      paths: ['/emp/attendance'],
    },
    { section: 'shifts', label: 'シフト', icon: '▦', paths: ['/emp/shifts'] },
    {
      section: 'requests',
      label: '申請',
      icon: '✓',
      paths: [
        '/emp/requests',
        '/emp/corrections',
        '/emp/hopes',
        '/emp/shift-change',
      ],
    },
  ],
  attendanceManager: [
    { section: 'home', label: 'ホーム', icon: '⌂', paths: ['/mgr/home'] },
    {
      section: 'shifts',
      label: 'シフト管理',
      icon: '▦',
      paths: ['/mgr/shifts'],
    },
    { section: 'hopes', label: 'シフト希望', icon: '▦', paths: ['/mgr/hopes'] },
    {
      section: 'corrections',
      label: '勤怠修正申請',
      icon: '✓',
      paths: ['/mgr/corrections'],
    },
    {
      section: 'changes',
      label: 'シフト日時変更申請',
      icon: '✓',
      paths: ['/mgr/shift-changes'],
    },
    { section: 'work', label: '勤務実態', icon: '◫', paths: ['/mgr/work'] },
  ],
  masterDataManager: [
    { section: 'home', label: 'ホーム', icon: '⌂', paths: ['/adm/home'] },
    {
      section: 'users',
      label: 'ユーザー一覧',
      icon: '♙',
      paths: ['/adm/users'],
    },
    {
      section: 'new',
      label: 'ユーザー登録',
      icon: '＋',
      paths: ['/adm/users-new'],
    },
    { section: 'units', label: '所属一覧', icon: '▦', paths: ['/adm/units'] },
  ],
};

export const VIEW_LABELS: Readonly<Record<View, string>> = {
  employee: '従業員',
  attendanceManager: '勤怠管理者',
  masterDataManager: 'マスタ管理者',
};

export const HOMES: Readonly<Record<View, string>> = {
  employee: '/emp/home',
  attendanceManager: '/mgr/home',
  masterDataManager: '/adm/home',
};

export const NOTIFICATIONS: Readonly<Record<View, string>> = {
  employee: '/emp/notifications',
  attendanceManager: '/mgr/notifications',
  masterDataManager: '/adm/notifications',
};

/** ユーザーに表示できる画面の種類を返す。すべてのユーザーは従業員の画面を使える。 */
export function allowedViews(user: CurrentUser): View[] {
  const views: View[] = ['employee'];
  if (user.is_attendance_manager) views.push('attendanceManager');
  if (user.is_master_data_manager) views.push('masterDataManager');
  return views;
}

/**
 * URL hash のパスから表示する画面を決める。
 * 権限の無い画面と存在しない画面は、従業員のホームに置き換える。
 */
export function resolve(path: string, user: CurrentUser | null): Destination {
  if (!user) return { path: LOGIN_PATH, screen: null };
  const pathname = path.split('?')[0] ?? '';
  const screen = Object.hasOwn(SCREENS, pathname)
    ? SCREENS[pathname]
    : undefined;
  if (screen && allowedViews(user).includes(screen.view)) {
    return { path, screen };
  }
  return { path: HOMES.employee, screen: SCREENS[HOMES.employee] ?? null };
}
