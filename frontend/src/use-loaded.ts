import { useEffect, useState } from 'react';

/**
 * 画面を開いたときに 1 回だけ取得する。取得が終わるまでは null を返す。
 * load は、描画のたびに作り直さない関数を渡す。
 */
export function useLoaded<Value>(load: () => Promise<Value>): Value | null {
  const [value, setValue] = useState<Value | null>(null);
  useEffect(() => {
    let active = true;
    void load().then((next) => {
      if (active) setValue(next);
    });
    return () => {
      active = false;
    };
  }, [load]);
  return value;
}
