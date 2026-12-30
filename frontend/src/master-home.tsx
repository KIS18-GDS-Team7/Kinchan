const ACTIONS = [
  ['/adm/users-new', 'ユーザーを登録する'],
  ['/adm/users', '編集するユーザーを選ぶ'],
  ['/adm/units', '所属一覧'],
] as const;

/** マスタ管理者のホーム画面。 */
export function MasterHome() {
  return (
    <section className="card">
      <h2>ユーザーと所属単位</h2>
      <div className="row-actions row-actions-start">
        {ACTIONS.map(([path, label]) => (
          <button
            key={path}
            type="button"
            className="btn"
            onClick={() => {
              window.location.hash = path;
            }}
          >
            {label}
          </button>
        ))}
      </div>
    </section>
  );
}
