import { expect, it } from 'vitest';
import { getListMyShiftsUrl } from '../src/api/generated/kinchan';

it('生成した API client は openapi.yaml の servers のパスを付ける', () => {
  expect(getListMyShiftsUrl()).toBe('/api/v1/me/shifts');
});
