import { useEffect, useRef, useState, type ReactNode } from 'react';

/** Closes something when the pointer goes down outside `ref`, or on Escape. */
export function useDismiss(ref: React.RefObject<HTMLElement | null>, open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && close();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [ref, open, close]);
}

/**
 * A button that opens a popover. `children` renders the popover's content, and gets a function that
 * closes it.
 */
export function Dropdown({
  label,
  title,
  className = 'tool-button',
  popoverClass = '',
  align = 'left',
  up = false,
  children,
}: {
  label: ReactNode;
  title?: string;
  className?: string;
  popoverClass?: string;
  align?: 'left' | 'right';
  /** Open above the button (e.g. in a bar at the bottom). */
  up?: boolean;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(() => setOpen(false)).current;
  useDismiss(ref, open, close);
  return (
    <div className="menu-anchor" ref={ref}>
      <button className={`${className} ${open ? 'open' : ''}`} title={title} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {label}
      </button>
      {open && <div className={`popover dropdown ${align} ${up ? 'up' : ''} ${popoverClass}`}>{children(close)}</div>}
    </div>
  );
}
