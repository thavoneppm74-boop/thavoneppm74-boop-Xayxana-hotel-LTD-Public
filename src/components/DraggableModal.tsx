import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { GripHorizontal, X } from 'lucide-react';

interface DraggableModalProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  icon?: ReactNode;
  maxWidthClass?: string;
  headerClassName?: string;
  children: ReactNode;
  zIndexClass?: string;
  allowWhenLicenseExpired?: boolean;
}

export function DraggableModal({
  open,
  onClose,
  title,
  subtitle,
  icon,
  maxWidthClass = 'max-w-lg',
  headerClassName = 'bg-gradient-to-r from-slate-50 via-teal-50/50 to-sky-50/50',
  children,
  zIndexClass = 'z-50',
  allowWhenLicenseExpired = false,
}: DraggableModalProps) {
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragStateRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    baseX: number;
    baseY: number;
  }>({ active: false, startX: 0, startY: 0, baseX: 0, baseY: 0 });

  useEffect(() => {
    if (open) {
      setOffset({ x: 0, y: 0 });
      setDragging(false);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      if (!dragStateRef.current.active) return;
      const dx = e.clientX - dragStateRef.current.startX;
      const dy = e.clientY - dragStateRef.current.startY;
      const maxX = Math.max(240, window.innerWidth * 0.65);
      const maxY = Math.max(180, window.innerHeight * 0.65);
      setOffset({
        x: Math.max(-maxX, Math.min(maxX, dragStateRef.current.baseX + dx)),
        y: Math.max(-maxY, Math.min(maxY, dragStateRef.current.baseY + dy)),
      });
    };

    const handlePointerUp = () => {
      if (dragStateRef.current.active) {
        dragStateRef.current.active = false;
        setDragging(false);
      }
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, []);

  if (!open) return null;

  const handleHeaderPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, input, select, textarea, [data-no-drag]')) {
      return;
    }
    e.preventDefault();
    dragStateRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      baseX: offset.x,
      baseY: offset.y,
    };
    setDragging(true);
  };

  return (
    <div
      className={`fixed inset-0 ${zIndexClass} bg-slate-900/40 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-hidden`}
      role="dialog"
      aria-modal="true"
      data-license-allow={allowWhenLicenseExpired ? 'true' : undefined}
    >
      <div
        style={{ transform: `translate3d(${offset.x}px, ${offset.y}px, 0)` }}
        className={`w-full ${maxWidthClass} bg-white rounded-2xl border border-slate-200/90 shadow-2xl overflow-hidden flex flex-col max-h-[92vh] ${
          dragging ? 'select-none' : 'transition-shadow'
        }`}
      >
        <div
          onPointerDown={handleHeaderPointerDown}
          title="ກົດເມົ້າຄ້າງໄວ້ເພື່ອຍ້າຍໜ້າຕ່າງແບບອິດສະຫຼະ"
          className={`flex items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200/80 cursor-move select-none shrink-0 ${headerClassName}`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <GripHorizontal className="w-4 h-4 text-slate-400 shrink-0" />
            {icon && <div className="shrink-0">{icon}</div>}
            <div className="min-w-0">
              <div className="text-base font-semibold text-slate-900 truncate">{title}</div>
              {subtitle && <div className="text-xs text-slate-500 mt-0.5 truncate">{subtitle}</div>}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ປິດໜ້າຕ່າງ"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-white/80 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-y-auto flex-1">{children}</div>
      </div>
    </div>
  );
}
