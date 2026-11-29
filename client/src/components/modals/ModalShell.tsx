import React, { useEffect, useId } from 'react';
import { X } from 'lucide-react';

export interface ModalShellProps {
  title: string;
  subtitle?: string;
  onClose: () => void;
  maxWidthClass?: string;
  children: React.ReactNode;
}

export function ModalShell({
  title,
  subtitle,
  onClose,
  maxWidthClass = 'max-w-lg',
  children,
}: ModalShellProps) {
  const titleId = useId();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`jr-modal-panel bg-white border border-stone-300 rounded-2xl w-full ${maxWidthClass} my-auto max-h-[92vh] flex flex-col overflow-hidden shadow-2xl`}
      >
        <div className="jr-form-header shrink-0">
          <div className="min-w-0">
            <h2 id={titleId} className="font-display text-base font-bold text-stone-900 truncate">
              {title}
            </h2>
            {subtitle && (
              <p className="text-xs text-stone-500 mt-0.5 truncate">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            aria-label="Close dialog"
            onClick={onClose}
            className="text-stone-500 hover:text-stone-900 hover:bg-stone-200/70 p-2 rounded-xl transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
