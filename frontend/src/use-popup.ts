import { useEffect, useRef, useState } from 'react';

/**
 * 押すと開く表示の開閉を持つ。
 * 外側を押したとき、Esc キーを押したとき、画面を移動したときに閉じる (ADR-0068)。
 */
export function usePopup() {
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const closeOnOutside = (event: PointerEvent) => {
      if (!container.current?.contains(event.target as Node)) close();
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    document.addEventListener('pointerdown', closeOnOutside);
    document.addEventListener('keydown', closeOnEscape);
    window.addEventListener('hashchange', close);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutside);
      document.removeEventListener('keydown', closeOnEscape);
      window.removeEventListener('hashchange', close);
    };
  }, [open]);

  return { open, setOpen, container };
}
