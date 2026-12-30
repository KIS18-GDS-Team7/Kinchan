import { describe, expect, it } from 'vitest';
import {
  allowedViews,
  HOMES,
  LOGIN_PATH,
  MENUS,
  resolve,
  SCREENS,
  type CurrentUser,
  type View,
} from '../src/navigation';

const employee: CurrentUser = {
  name: '従業員',
  is_attendance_manager: false,
  is_master_data_manager: false,
};
const attendanceManager = { ...employee, is_attendance_manager: true };
const masterDataManager = { ...employee, is_master_data_manager: true };

describe('allowedViews', () => {
  it('権限に応じた画面の種類を返す', () => {
    expect(allowedViews(employee)).toEqual(['employee']);
    expect(allowedViews(attendanceManager)).toEqual([
      'employee',
      'attendanceManager',
    ]);
    expect(allowedViews(masterDataManager)).toEqual([
      'employee',
      'masterDataManager',
    ]);
  });
});

describe('resolve', () => {
  it('ログインしていない場合はログインへ移動する', () => {
    expect(resolve('/emp/home', null)).toEqual({
      path: LOGIN_PATH,
      screen: null,
    });
  });

  it.each([employee, attendanceManager, masterDataManager])(
    '最初は権限にかかわらず従業員のホームを表示する',
    (user) => {
      expect(resolve('', user).path).toBe('/emp/home');
    },
  );

  it('権限のある画面はクエリを残して表示する', () => {
    const path = '/mgr/attendance?user=1&date=2026-10-14';
    const destination = resolve(path, attendanceManager);
    expect(destination.path).toBe(path);
    expect(destination.screen?.title).toBe('勤怠修正');
  });

  it.each([
    ['従業員が勤怠管理者の画面を開く', '/mgr/shifts', employee],
    ['従業員がマスタ管理者の画面を開く', '/adm/user?id=2', employee],
    ['勤怠管理者がマスタ管理者の画面を開く', '/adm/users', attendanceManager],
    ['マスタ管理者が勤怠管理者の画面を開く', '/mgr/shifts', masterDataManager],
    ['廃止した申請画面を開く', '/emp/requests', employee],
    ['廃止したメニュー画面を開く', '/emp/menu', employee],
    ['存在しない画面を開く', '/does-not-exist', attendanceManager],
    ['Object の既定のプロパティ名を開く', 'constructor', employee],
  ])('%s場合は従業員のホームにする', (_name, path, user) => {
    expect(resolve(path, user).path).toBe('/emp/home');
  });
});

describe('MENUS', () => {
  it.each(Object.keys(MENUS) as View[])(
    '%s のメニューの移動先は、同じ種類と区分の画面である',
    (view) => {
      expect(SCREENS[HOMES[view]]?.view).toBe(view);
      for (const item of MENUS[view]) {
        if (item.path === null) continue;
        expect(SCREENS[item.path]).toMatchObject({
          view,
          section: item.section,
        });
      }
    },
  );
});
