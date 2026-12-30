import type { ReactNode } from 'react';
import { AccountMenu, type Account } from './account-menu';
import { EmployeeRequestLinks } from './employee-request-links';
import {
  allowedViews,
  HOMES,
  MENUS,
  NOTIFICATIONS,
  SCREENS,
  VIEW_LABELS,
  type MenuItem,
  type Screen,
} from './navigation';
import { usePopup } from './use-popup';

function MenuEntry({ item, active }: { item: MenuItem; active: boolean }) {
  const { open, setOpen, container } = usePopup();
  const className = active ? 'nav-link active' : 'nav-link';
  const content = (
    <>
      <span className="nav-icon" aria-hidden="true">
        {item.icon}
      </span>
      <span>{item.label}</span>
    </>
  );

  if (item.path !== null) {
    return (
      <a
        className={className}
        href={`#${item.path}`}
        aria-current={active ? 'page' : undefined}
      >
        {content}
      </a>
    );
  }
  return (
    <div className="nav-dropdown" ref={container}>
      <button
        type="button"
        className={className}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {content}
      </button>
      {open && (
        <div className="nav-dropdown-menu">
          <EmployeeRequestLinks onSelect={() => setOpen(false)} />
        </div>
      )}
    </div>
  );
}

interface ShellProps {
  user: Account;
  screen: Screen;
  /** 選択中として表示するメニュー。 */
  section: string;
  children: ReactNode;
}

/** 全画面で共通の枠。メニューと、表示する画面の切り替えを持つ。 */
export function Shell({ user, screen, section, children }: ShellProps) {
  const views = allowedViews(user);
  return (
    <div className={`app-shell layout-${screen.view}`}>
      <header className="topbar">
        <h1 className="page-title">{screen.title}</h1>
        <a
          className="topbar-link"
          href={`#${NOTIFICATIONS[screen.view]}`}
          aria-current={
            screen === SCREENS[NOTIFICATIONS[screen.view]] ? 'page' : undefined
          }
        >
          通知
        </a>
        <AccountMenu user={user} view={screen.view} />
        {views.length > 1 && (
          <nav className="view-switch" aria-label="表示する画面">
            {views.map((view) => (
              <a
                key={view}
                href={`#${HOMES[view]}`}
                aria-current={view === screen.view ? 'true' : undefined}
              >
                {VIEW_LABELS[view]}
              </a>
            ))}
          </nav>
        )}
      </header>
      <nav className="main-nav" aria-label="メニュー">
        <div className="brand-mark">Kinchan</div>
        {MENUS[screen.view].map((item) => (
          <MenuEntry
            key={`${screen.view}-${item.section}`}
            item={item}
            active={item.section === section}
          />
        ))}
      </nav>
      <main className="content">{children}</main>
    </div>
  );
}
