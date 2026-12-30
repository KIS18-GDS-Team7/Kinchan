import { useEffect, useState, type ReactNode } from 'react';
import type { LoadResult } from './attendance';
import type { DecisionOutcome } from './decision';
import { DecisionDialog } from './decision-dialog';
import {
  fetchManagedDirectory,
  PENDING_FILTER,
  type ManagedDirectory,
  type ManagedFilter,
} from './managed';
import { ManagedFilterForm } from './managed-filter-form';

/** 一覧の 1 件の表示。 */
export interface RequestRow {
  id: number;
  /** 従業員の氏名。 */
  name: string;
  /** 詳細のボタンの読み上げで、同じ従業員の申請を区別する文字列。 */
  subject: string;
  content: ReactNode;
  /** 詳細のボタンに並べる操作。 */
  actions?: ReactNode;
}

/** 詳細と、承認・却下の確認の表示。 */
export interface RequestDescription {
  pending: boolean;
  /** 申請した従業員の ID。 */
  requesterId: number;
  summary: ReactNode;
  preview: ReactNode;
}

interface ManagedRequestsProps<Item, Detail> {
  /** 申請の種類の名称。 */
  label: string;
  /** ログインしているユーザーの ID。自分自身の申請を見分けるのに使う。 */
  userId: number;
  /** 最初に詳細を表示する申請の ID。無ければ null。 */
  requestId: number | null;
  /** fetchList と fetchDetail は、描画のたびに作らず、同じ関数を渡す。 */
  fetchList: (filter: ManagedFilter) => Promise<LoadResult<Item[]>>;
  fetchDetail: (
    id: number,
    directory: ManagedDirectory,
  ) => Promise<LoadResult<Detail>>;
  approve: (id: number) => Promise<DecisionOutcome>;
  reject: (id: number, reason: string) => Promise<DecisionOutcome>;
  /** 最初に表示する、他の画面での操作の結果。無ければ null。 */
  initialNotice?: string | null;
  /** 条件の上に表示する操作。setNotice は結果を表示する。 */
  toolbar?: (
    directory: ManagedDirectory,
    setNotice: (message: string) => void,
  ) => ReactNode;
  row: (item: Item, directory: ManagedDirectory) => RequestRow;
  describe: (detail: Detail, directory: ManagedDirectory) => RequestDescription;
}

type ScreenProps<Item, Detail> = ManagedRequestsProps<Item, Detail> & {
  directory: ManagedDirectory;
};

function ManagedRequestDialog<Item, Detail>({
  id,
  label,
  userId,
  fetchDetail,
  approve,
  reject,
  describe,
  directory,
  onClose,
  onFinish,
}: ScreenProps<Item, Detail> & {
  id: number;
  onClose: () => void;
  onFinish: (message: string | null) => void;
}) {
  const [detail, setDetail] = useState<LoadResult<Detail> | null>(null);

  useEffect(() => {
    let active = true;
    void fetchDetail(id, directory).then((result) => {
      if (active) setDetail(result);
    });
    return () => {
      active = false;
    };
  }, [id, fetchDetail, directory]);

  let view: Parameters<typeof DecisionDialog>[0]['detail'];
  if (detail?.kind === 'loaded') {
    const { requesterId, ...value } = describe(detail.value, directory);
    view = { kind: 'loaded', value: { ...value, own: requesterId === userId } };
  } else {
    view = detail;
  }
  return (
    <DecisionDialog
      label={label}
      detail={view}
      approve={() => approve(id)}
      reject={(reason) => reject(id, reason)}
      onClose={onClose}
      onFinish={onFinish}
    />
  );
}

function RequestList({
  label,
  rows,
  onSelect,
}: {
  label: string;
  rows: RequestRow[];
  onSelect: (id: number) => void;
}) {
  if (rows.length === 0) {
    return <p className="card">条件に合う{label}はありません。</p>;
  }
  return (
    <ul className="plain-list day-list">
      {rows.map(({ id, name, subject, content, actions }) => (
        <li key={id} className="card">
          <div className="day-head">
            <h2>{name}</h2>
            <div className="row-actions">
              {actions}
              <button
                type="button"
                className="btn"
                aria-label={`${name}の${subject}の${label}の詳細`}
                onClick={() => onSelect(id)}
              >
                詳細
              </button>
            </div>
          </div>
          {content}
        </li>
      ))}
    </ul>
  );
}

function RequestScreen<Item, Detail>(props: ScreenProps<Item, Detail>) {
  const {
    label,
    requestId,
    initialNotice,
    fetchList,
    toolbar,
    row,
    directory,
  } = props;
  const [notice, setNotice] = useState(initialNotice ?? null);
  // 同じ条件でも取得し直せるように、指定するたびに新しいオブジェクトにする
  const [filter, setFilter] = useState(PENDING_FILTER);
  // 取得した条件も持ち、別の条件の結果を表示しないようにする
  const [loaded, setLoaded] = useState<{
    filter: ManagedFilter;
    result: LoadResult<Item[]>;
  } | null>(null);
  const [selectedId, setSelectedId] = useState(requestId);

  useEffect(() => {
    let active = true;
    void fetchList(filter).then((result) => {
      if (active) setLoaded({ filter, result });
    });
    return () => {
      active = false;
    };
  }, [filter, fetchList]);

  const result = loaded?.filter === filter ? loaded.result : null;
  return (
    <div className="stack">
      <div role="status">{notice && <p className="card">{notice}</p>}</div>
      {toolbar?.(directory, setNotice)}
      <ManagedFilterForm
        directory={directory}
        onSubmit={(next) => {
          setNotice(null);
          setFilter(next);
        }}
      />
      <div aria-live="polite">
        {result === null && <p className="card">読み込み中です。</p>}
        {result?.kind === 'failed' && <p className="card">{result.message}</p>}
        {result?.kind === 'loaded' && (
          <RequestList
            label={label}
            rows={result.value.map((item) => row(item, directory))}
            onSelect={(id) => {
              setNotice(null);
              setSelectedId(id);
            }}
          />
        )}
      </div>
      {selectedId !== null && (
        <ManagedRequestDialog
          {...props}
          id={selectedId}
          onClose={() => setSelectedId(null)}
          onFinish={(message) => {
            setSelectedId(null);
            setNotice(message);
            setFilter({ ...filter });
          }}
        />
      )}
    </div>
  );
}

/** 管理先の従業員の申請を一覧表示し、承認・却下する画面。 */
export function ManagedRequests<Item, Detail>(
  props: ManagedRequestsProps<Item, Detail>,
) {
  const [directory, setDirectory] =
    useState<LoadResult<ManagedDirectory> | null>(null);

  useEffect(() => {
    let active = true;
    void fetchManagedDirectory().then((result) => {
      if (active) setDirectory(result);
    });
    return () => {
      active = false;
    };
  }, []);

  if (!directory) return <p className="card">読み込み中です。</p>;
  if (directory.kind === 'failed') {
    return <p className="card">{directory.message}</p>;
  }
  if (directory.value.units.length === 0) {
    return <p className="card">管理先が割り当てられていません。</p>;
  }
  return <RequestScreen {...props} directory={directory.value} />;
}
