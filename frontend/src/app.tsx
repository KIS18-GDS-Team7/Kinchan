import { StrictMode, useEffect, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { resolve, type CurrentUser } from './navigation';
import { Shell } from './shell';
import './styles.css';

// 認証の方式と、ログインしているユーザーの取得は API の仕様で TBD。
// 決まるまで、開発サーバーでだけ全画面を開ける仮のユーザーを使う。
const currentUser: CurrentUser | null = import.meta.env.DEV
  ? {
      name: '開発用ユーザー',
      is_attendance_manager: true,
      is_master_data_manager: true,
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
  return (
    <Shell user={currentUser} screen={screen}>
      <p className="card">この画面は未実装です。</p>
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
