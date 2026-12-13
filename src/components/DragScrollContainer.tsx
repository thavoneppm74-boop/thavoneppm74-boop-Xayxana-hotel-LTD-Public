import { useEffect, useRef, useState, type ReactNode } from 'react';

interface DragScrollContainerProps {
  children: ReactNode;
  className?: string;
}

/**
 * Horizontal scroll container without visible scrollbars.
 * Supports:
 * - Touch swipe (touch-pan-x)
 * - Mouse click-and-drag scrolling (with click suppression when dragged)
 * - Mouse wheel vertical-to-horizontal scrolling when hovering over the strip
 */
export function DragScrollContainer({ children, className = '' }: DragScrollContainerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    active: boolean;
    startX: number;
    startScrollLeft: number;
    didDrag: boolean;
  }>({
    active: false,
    startX: 0,
    startScrollLeft: 0,
    didDrag: false,
  });
  const [isDragging, setIsDragging] = useState(false);

  // Non-passive wheel listener so vertical mouse wheel smoothly scrolls horizontally
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth + 1) return;
      if (Math.abs(e.deltaY) >= Math.abs(e.deltaX) && e.deltaY !== 0) {
        e.preventDefault();
        el.scrollLeft += e.deltaY;
      }
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', handleWheel);
    };
  }, []);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      const state = dragStateRef.current;
      const el = containerRef.current;
      if (!state.active || !el) return;
      const dx = e.clientX - state.startX;
      if (Math.abs(dx) > 5) {
        state.didDrag = true;
      }
      el.scrollLeft = state.startScrollLeft - dx;
    };

    const handleMouseUp = () => {
      if (!dragStateRef.current.active) return;
      dragStateRef.current.active = false;
      setIsDragging(false);
      // Clear didDrag right after any queued click event runs
      window.setTimeout(() => {
        dragStateRef.current.didDrag = false;
      }, 0);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, []);

  return (
    <div
      ref={containerRef}
      onMouseDown={(e) => {
        if (e.button !== 0) return;
        const target = e.target as HTMLElement | null;
        if (target && target.closest('input, textarea, select, option')) {
          return;
        }
        const el = containerRef.current;
        if (!el) return;
        dragStateRef.current = {
          active: true,
          startX: e.clientX,
          startScrollLeft: el.scrollLeft,
          didDrag: false,
        };
        setIsDragging(true);
      }}
      onClickCapture={(e) => {
        if (dragStateRef.current.didDrag) {
          e.preventDefault();
          e.stopPropagation();
          dragStateRef.current.didDrag = false;
        }
      }}
      className={`overflow-x-auto no-scrollbar touch-pan-x select-none ${
        isDragging ? 'cursor-grabbing' : 'cursor-grab'
      } ${className}`}
    >
      {children}
    </div>
  );
}
