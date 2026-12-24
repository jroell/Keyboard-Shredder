import { useLayoutEffect, useRef, type ReactNode } from 'react';

type Props = {
  /** The id of the heading that names the dialog. */
  titleId: string;
  className?: string;
  /** Escape. A dialog on the way into the game always has a way past it. */
  onDismiss: () => void;
  children: ReactNode;
};

/** The browser's own modal dialog, which keeps the focus inside and gives it back when the dialog goes away. */
export default function Dialog({ titleId, className = '', onDismiss, children }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      className={`modal ${className}`}
      aria-labelledby={titleId}
      onCancel={event => {
        event.preventDefault();
        onDismiss();
      }}
    >
      {children}
    </dialog>
  );
}
