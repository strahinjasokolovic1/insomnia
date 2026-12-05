"use client";

import { useCallback, useRef } from 'react';

const MOVE_TOLERANCE = 10;

// Tap runs onTap, holding for `ms` runs onLongPress instead. Moving the
// finger (scrolling the strip) cancels both.
export function useLongPress(onLongPress: () => void, onTap: () => void, ms = 450) {
  const timer = useRef(0);
  const fired = useRef(false);
  const start = useRef<{ x: number; y: number } | null>(null);

  const cancel = useCallback(() => {
    window.clearTimeout(timer.current);
    start.current = null;
  }, []);

  return {
    onPointerDown: (event: React.PointerEvent) => {
      if (event.button !== 0) return;
      fired.current = false;
      start.current = { x: event.clientX, y: event.clientY };
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        fired.current = true;
        start.current = null;
        onLongPress();
      }, ms);
    },
    onPointerMove: (event: React.PointerEvent) => {
      if (!start.current) return;
      if (Math.hypot(event.clientX - start.current.x, event.clientY - start.current.y) > MOVE_TOLERANCE) {
        cancel();
        fired.current = true;
      }
    },
    onPointerUp: cancel,
    onPointerCancel: () => {
      cancel();
      fired.current = true;
    },
    onPointerLeave: cancel,
    onClick: () => {
      if (fired.current) {
        fired.current = false;
        return;
      }
      onTap();
    },
    onContextMenu: (event: React.MouseEvent) => event.preventDefault(),
  };
}
