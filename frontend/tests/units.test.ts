import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchUnits, registerUnit, unitNameError } from '../src/units';

const UNITS = [{ id: 1, name: '営業' }];

function stub(status: number, body: unknown) {
  const bodies: unknown[] = [];
  vi.stubGlobal('fetch', (_url: string, init?: RequestInit) => {
    if (init?.body) bodies.push(JSON.parse(init.body as string));
    return Promise.resolve(Response.json(body, { status }));
  });
  return bodies;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('unitNameError', () => {
  it.each([
    ['総務', null],
    ['', '入力してください'],
    [' 　', '入力してください'],
    [' 営業 ', '同じ名称'],
  ])('「%s」を検査する', (name, expected) => {
    const error = unitNameError(name, UNITS);
    if (expected === null) expect(error).toBeNull();
    else expect(error).toContain(expected);
  });
});

describe('fetchUnits', () => {
  it('取得した所属単位か、失敗を返す', async () => {
    stub(200, UNITS);
    expect(await fetchUnits()).toEqual({ kind: 'loaded', value: UNITS });
    stub(403, { code: 'FORBIDDEN', message: '' });
    expect((await fetchUnits()).kind).toBe('failed');
  });
});

describe('registerUnit', () => {
  it('前後の空白を除いて登録する', async () => {
    const bodies = stub(201, UNITS[0]);
    expect(await registerUnit(' 総務 ')).toEqual({ kind: 'submitted' });
    expect(bodies).toEqual([{ name: '総務' }]);
  });

  it.each([
    ['INVALID_INPUT', 'invalid', '誤り'],
    ['ORGANIZATION_UNIT_NAME_DUPLICATED', 'invalid', '同じ名称'],
    ['FORBIDDEN', 'rejected', 'マスタ管理者権限が無い'],
    ['UNAUTHENTICATED', 'rejected', 'ログインしていない'],
    ['INTERNAL_ERROR', 'failed', '保存に失敗'],
  ])('%s は %s にする', async (code, kind, message) => {
    stub(409, { code, message: '' });
    const outcome = await registerUnit('総務');
    expect(outcome.kind).toBe(kind);
    expect('message' in outcome && outcome.message).toContain(message);
  });

  it('応答を受け取れなければ、完了している場合があることを返す', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
    const outcome = await registerUnit('総務');
    expect('message' in outcome && outcome.message).toContain(
      '完了している場合があります',
    );
  });
});
