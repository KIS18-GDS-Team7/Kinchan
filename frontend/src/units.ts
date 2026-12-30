import {
  createOrganizationUnit,
  listOrganizationUnits,
} from './api/generated/kinchan';
import type { OrganizationUnit } from './api/generated/model';
import type { LoadResult } from './attendance';
import type { SubmitOutcome } from './correction';
import { submit } from './submission';

const NAME_REQUIRED_MESSAGE = '所属単位名を入力してください。';
const NAME_DUPLICATED_MESSAGE =
  '同じ名称の所属単位が登録されています。別の名称を入力してください。';

/** 登録されているすべての所属単位を取得する。 */
export async function fetchUnits(): Promise<LoadResult<OrganizationUnit[]>> {
  try {
    const response = await listOrganizationUnits();
    if (response.status === 200) {
      return { kind: 'loaded', value: response.data };
    }
  } catch {
    // 応答が 200 以外の場合と同じ扱いにする
  }
  return { kind: 'failed', message: '所属単位を取得できませんでした。' };
}

/** 所属単位名の誤りを返す。誤りが無ければ null (UC-108 Alt-1・Alt-2)。 */
export function unitNameError(
  name: string,
  units: OrganizationUnit[],
): string | null {
  const trimmed = name.trim();
  if (!trimmed) return NAME_REQUIRED_MESSAGE;
  return units.some((unit) => unit.name === trimmed)
    ? NAME_DUPLICATED_MESSAGE
    : null;
}

/** 所属単位を登録する (UC-108)。 */
export function registerUnit(name: string): Promise<SubmitOutcome> {
  return submit(
    '所属単位の登録',
    'マスタ管理者権限',
    () => createOrganizationUnit({ name: name.trim() }),
    ({ code }) => {
      switch (code) {
        case 'INVALID_INPUT':
          return { kind: 'invalid', message: '所属単位名に誤りがあります。' };
        case 'ORGANIZATION_UNIT_NAME_DUPLICATED':
          return { kind: 'invalid', message: NAME_DUPLICATED_MESSAGE };
        default:
          return null;
      }
    },
  );
}
