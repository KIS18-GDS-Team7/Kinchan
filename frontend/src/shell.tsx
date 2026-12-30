import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  allowedViews,
  HOMES,
  MENU_PATH,
  MENUS,
  NOTIFICATIONS,
  SCREENS,
  VIEW_LABELS,
  type CurrentUser,
  type MenuItem,
  type Screen,
} from './navigation';

function MenuEntry({ item, active }: { item: MenuItem; active: boolean }) {
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const closeOnOutside = (event: PointerEvent) => {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', closeOnOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);

  const className = active ? 'nav-link active' : 'nav-link';
  const content = (
    <>
      <span className="nav-icon" aria-hidden="true">
        {item.icon}
      </span>
      <span>{item.label}</span>
    </>
  );

  if (item.paths.length === 1) {
    return (
      <a
        className={className}
        href={`#${item.paths[0]}`}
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
          {item.paths.map((path) => (
            <a key={path} href={`#${path}`} onClick={() => setOpen(false)}>
              {SCREENS[path]?.title}
            </a>
          ))}
        </div>
      )}
    </div>
  );
}

interface ShellProps {
  user: CurrentUser;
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
        {screen.view === 'employee' ? (
          <a
            className="profile-chip"
            href={`#${MENU_PATH}`}
            aria-label={`${user.name}のメニュー`}
            aria-current={screen === SCREENS[MENU_PATH] ? 'page' : undefined}
          >
            {user.name}
          </a>
        ) : (
          <span className="profile-chip">{user.name}</span>
        )}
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
