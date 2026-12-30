import { useEffect, useId, useRef, type ReactNode } from 'react';

interface DialogProps {
  title: string;
  /** Esc キーで閉じるときに呼ぶ。閉じる操作は呼び出し側が描画をやめて行う。 */
  onClose: () => void;
  children: ReactNode;
}

/** 開いた状態で描画する、画面の操作を止めるダイアログ。 */
export function Dialog({ title, onClose, children }: DialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        // 処理中は閉じないなど、閉じるかどうかを呼び出し側だけで決める
        event.preventDefault();
        onClose();
      }}
    >
      <h2 id={titleId}>{title}</h2>
      {children}
    </dialog>
  );
}
