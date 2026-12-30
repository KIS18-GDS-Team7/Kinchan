import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Account } from '../src/account-menu';
import { resolve } from '../src/navigation';
import { Shell } from '../src/shell';

const employee: Account = {
  name: '従業員 <b>',
  username: 'user',
  organization_unit: null,
  is_attendance_manager: false,
  is_master_data_manager: false,
};

function render(path: string, user: Account): string {
  const { screen } = resolve(path, user);
  if (!screen) throw new Error('画面がありません。');
  return renderToStaticMarkup(
    <Shell user={user} screen={screen} section={screen.section}>
      本文
    </Shell>,
  );
}

describe('Shell', () => {
  it('従業員だけの権限では、画面の切り替えを表示しない', () => {
    const html = render('/emp/home', employee);
    expect(html).not.toContain('表示する画面');
    expect(html).toContain('申請');
    expect(html).toContain('従業員 &lt;b&gt;');
    expect(html).toContain('従業員 &lt;b&gt;のアカウントメニュー');
  });

  it('勤怠管理者には、勤怠管理者の画面への切り替えを表示する', () => {
    const html = render('/mgr/shifts', {
      ...employee,
      is_attendance_manager: true,
    });
    expect(html).toContain('href="#/mgr/home"');
    expect(html).not.toContain('href="#/adm/home"');
    expect(html).toContain('アカウントメニュー');
    expect(html).toContain('href="#/mgr/shifts" aria-current="page"');
  });
});
