import { useEffect, useRef, useState, type ReactNode } from 'react';

export interface MobileDrawerProps {
  open: boolean;
  onClose: () => void;
  side?: 'left' | 'right';
  width?: number;
  children: ReactNode;
}

export function MobileDrawer({
  open,
  onClose,
  side = 'left',
  width = 280,
  children,
}: MobileDrawerProps) {
  const [mounted, setMounted] = useState(open);
  const [animateIn, setAnimateIn] = useState(false);
  const touchStartX = useRef<number | null>(null);
  const touchDeltaX = useRef<number>(0);
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) {
      setMounted(true);
      const t = window.setTimeout(() => setAnimateIn(true), 16);
      return () => window.clearTimeout(t);
    }
    setAnimateIn(false);
    const t = window.setTimeout(() => setMounted(false), 240);
    return () => window.clearTimeout(t);
  }, [open]);

  if (!mounted) return null;

  const baseTransform = side === 'left' ? `translateX(-100%)` : `translateX(100%)`;
  const transform = animateIn ? 'translateX(0)' : baseTransform;

  function onTouchStart(e: React.TouchEvent<HTMLDivElement>) {
    touchStartX.current = e.touches[0]?.clientX ?? null;
    touchDeltaX.current = 0;
  }
  function onTouchMove(e: React.TouchEvent<HTMLDivElement>) {
    if (touchStartX.current === null) return;
    const x = e.touches[0]?.clientX ?? touchStartX.current;
    touchDeltaX.current = x - touchStartX.current;
    const el = panelRef.current;
    if (!el) return;
    if (side === 'left' && touchDeltaX.current < 0) {
      el.style.transform = `translateX(${touchDeltaX.current}px)`;
    } else if (side === 'right' && touchDeltaX.current > 0) {
      el.style.transform = `translateX(${touchDeltaX.current}px)`;
    }
  }
  function onTouchEnd() {
    const el = panelRef.current;
    if (el) el.style.transform = '';
    const dist = touchDeltaX.current;
    touchStartX.current = null;
    touchDeltaX.current = 0;
    if (side === 'left' && dist < -60) onClose();
    if (side === 'right' && dist > 60) onClose();
  }

  return (
    <>
      <div
        data-testid="mobile-drawer-scrim"
        style={scrimStyle(animateIn)}
        onClick={onClose}
      />
      <div
        ref={panelRef}
        data-testid="mobile-drawer"
        data-side={side}
        data-open={animateIn ? 'true' : 'false'}
        style={panelStyle(side, width, transform)}
        role="dialog"
        aria-modal="true"
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
      >
        {children}
      </div>
    </>
  );
}

function scrimStyle(animateIn: boolean): React.CSSProperties {
  return {
    position: 'absolute',
    inset: 0,
    background: 'rgba(0,0,0,0.35)',
    zIndex: 19,
    opacity: animateIn ? 1 : 0,
    transition: 'opacity 200ms ease',
    pointerEvents: animateIn ? 'auto' : 'none',
  };
}

function panelStyle(
  side: 'left' | 'right',
  width: number,
  transform: string,
): React.CSSProperties {
  return {
    position: 'absolute',
    top: 0,
    bottom: 0,
    [side]: 0,
    width,
    background: '#fff',
    zIndex: 20,
    display: 'flex',
    flexDirection: 'column',
    boxShadow:
      side === 'left'
        ? '2px 0 8px rgba(0,0,0,0.18)'
        : '-2px 0 8px rgba(0,0,0,0.18)',
    transform,
    transition: 'transform 220ms ease',
    willChange: 'transform',
  };
}
