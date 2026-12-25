'use client';

import { X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';

import { BrandLogo } from '@/components/brand-logo';
import { SidebarNav } from '@/components/sidebar-nav';

/**
 * Slide-over menu for screens below `lg`. Mounted only while open (so the page never holds two
 * "Điều hướng chính" landmarks); Escape, the backdrop, the X and any link close it, the page
 * behind does not scroll, and focus goes back to the button that opened it.
 */
export function MobileDrawer({
  onClose,
  returnFocusTo,
}: {
  onClose: () => void;
  returnFocusTo: RefObject<HTMLButtonElement | null>;
}) {
  const closeButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const opener = returnFocusTo.current;
    closeButton.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      opener?.focus();
    };
  }, [onClose, returnFocusTo]);

  return (
    <div className="lg:hidden">
      <button
        type="button"
        tabIndex={-1}
        aria-label="Đóng menu"
        onClick={onClose}
        className="fixed inset-0 z-40 cursor-default bg-foreground/40"
      />
      <div
        id="mobile-menu"
        role="dialog"
        aria-modal="true"
        aria-label="Menu"
        className="fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col bg-card shadow-xl"
      >
        <div className="flex h-16 items-center justify-between border-b px-4">
          <BrandLogo onClick={onClose} />
          <button
            ref={closeButton}
            type="button"
            onClick={onClose}
            aria-label="Đóng menu"
            className="grid size-10 place-items-center rounded-lg hover:bg-accent"
          >
            <X aria-hidden className="size-5" />
          </button>
        </div>
        <div className="overflow-y-auto">
          <SidebarNav onNavigate={onClose} />
        </div>
      </div>
    </div>
  );
}
