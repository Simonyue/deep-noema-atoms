'use client';

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface TooltipProps {
  content: string;
  subtext?: string;
  side?: 'top' | 'bottom';
  children: React.ReactNode;
}

/**
 * Apple HIG floating frosted tooltip rendered into document.body via Portal.
 * Escapes backdrop-filter, transform, and overflow-hidden containing blocks so
 * viewport coordinates from getBoundingClientRect() are always pixel-accurate.
 */
export function Tooltip({ content, subtext, side = 'bottom', children }: TooltipProps) {
  const triggerRef = useRef<HTMLSpanElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [pos, setPos] = useState<{ x: number; y: number; actualSide: 'top' | 'bottom' } | null>(null);

  const clearTimer = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const hide = () => {
    clearTimer();
    setPos(null);
  };

  useEffect(() => {
    const onScroll = () => hide();
    window.addEventListener('scroll', onScroll, true);
    return () => {
      clearTimer();
      window.removeEventListener('scroll', onScroll, true);
    };
  }, []);

  const handleEnter = () => {
    clearTimer();
    timerRef.current = setTimeout(() => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) return;

      let actualSide = side;
      if (side === 'top' && rect.top < 76) {
        actualSide = 'bottom';
      } else if (side === 'bottom' && window.innerHeight - rect.bottom < 76) {
        actualSide = 'top';
      }

      const halfMax = 120;
      const clampedX = Math.max(
        halfMax + 8,
        Math.min(rect.left + rect.width / 2, window.innerWidth - halfMax - 8)
      );
      const y = actualSide === 'top' ? rect.top - 8 : rect.bottom + 8;

      setPos({ x: clampedX, y, actualSide });
    }, 160);
  };

  return (
    <span
      ref={triggerRef}
      onMouseEnter={handleEnter}
      onMouseLeave={hide}
      onMouseDown={hide}
      onFocus={handleEnter}
      onBlur={hide}
      className="inline-flex items-center"
    >
      {children}
      {pos &&
        typeof document !== 'undefined' &&
        createPortal(
          <span
            role="tooltip"
            style={{
              position: 'fixed',
              left: pos.x,
              top: pos.y,
              transform:
                pos.actualSide === 'top'
                  ? 'translate(-50%, -100%)'
                  : 'translate(-50%, 0)',
              zIndex: 9999,
            }}
            className="pointer-events-none max-w-[236px] rounded-xl bg-[#1d1d1f]/92 text-white backdrop-blur-md px-3 py-2 shadow-[0_8px_24px_rgba(0,0,0,0.22)] border border-white/10 text-left"
          >
            <span className="block text-[11px] font-medium leading-snug text-white">
              {content}
            </span>
            {subtext && (
              <span className="block text-[10px] leading-snug text-zinc-300 mt-0.5">
                {subtext}
              </span>
            )}
          </span>,
          document.body
        )}
    </span>
  );
}
