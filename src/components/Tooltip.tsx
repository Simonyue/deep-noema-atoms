'use client';

import React, { useRef, useState } from 'react';

interface TooltipProps {
  content: string;
  subtext?: string;
  side?: 'top' | 'bottom';
  children: React.ReactNode;
}

/**
 * Apple HIG floating frosted tooltip using fixed viewport coordinates
 * so it never clips inside overflow-hidden or scrollable toolbars.
 */
export function Tooltip({ content, subtext, side = 'bottom', children }: TooltipProps) {
  const triggerRef = useRef<HTMLSpanElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);

  const handleEnter = () => {
    timerRef.current = setTimeout(() => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const clampedX = Math.max(110, Math.min(rect.left + rect.width / 2, window.innerWidth - 110));
      const y = side === 'top' ? rect.top - 8 : rect.bottom + 8;
      setPos({ x: clampedX, y });
    }, 180);
  };

  const handleLeave = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setPos(null);
  };

  return (
    <span
      ref={triggerRef}
      onMouseEnter={handleEnter}
      onMouseLeave={handleLeave}
      onFocus={handleEnter}
      onBlur={handleLeave}
      className="inline-flex items-center"
    >
      {children}
      {pos && (
        <span
          role="tooltip"
          style={{
            left: pos.x,
            top: pos.y,
            transform: side === 'top' ? 'translate(-50%, -100%)' : 'translate(-50%, 0)',
          }}
          className="fixed z-[100] pointer-events-none max-w-[230px] rounded-xl bg-[#1d1d1f]/92 text-white backdrop-blur-md px-3 py-2 shadow-[0_8px_24px_rgba(0,0,0,0.22)] border border-white/10 text-left animate-in fade-in duration-150"
        >
          <span className="block text-[11px] font-medium leading-snug text-white">
            {content}
          </span>
          {subtext && (
            <span className="block text-[10px] leading-snug text-zinc-300 mt-0.5">
              {subtext}
            </span>
          )}
        </span>
      )}
    </span>
  );
}
