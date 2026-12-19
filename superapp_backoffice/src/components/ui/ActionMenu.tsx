'use client';

import React, { useState, useRef, useEffect, useLayoutEffect, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';

/** Where the open menu sits on screen (fixed position, next to its trigger). */
interface MenuPosition {
  top?: number;
  bottom?: number;
  left?: number;
  right?: number;
  upward: boolean;
}

const MENU_GAP = 4;
const MENU_MIN_SPACE = 220;

export type ActionMenuItemVariant = 'default' | 'primary' | 'info' | 'warning' | 'danger';

export interface ActionMenuItem {
  label: string;
  icon?: ReactNode;
  onClick?: () => void;
  href?: string;
  /** Tooltip, used e.g. for the server reason of a disabled action. */
  title?: string;
  variant?: ActionMenuItemVariant;
  disabled?: boolean;
  hidden?: boolean;
  divider?: boolean; // Renders a divider line above this item
}

export interface ActionMenuProps {
  items: ActionMenuItem[];
  trigger?: ReactNode;
  align?: 'left' | 'right';
  className?: string;
  menuClassName?: string;
  ariaLabel?: string;
  triggerClassName?: string;
}

export function ActionMenu({
  items,
  trigger,
  align = 'right',
  className = '',
  menuClassName = '',
  ariaLabel = 'Actions menu',
  triggerClassName,
}: ActionMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [position, setPosition] = useState<MenuPosition | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  // The menu is drawn in a layer above the page (a portal), placed next to
  // its trigger: a table card or any scrolling parent can no longer clip it.
  // Opens upward when there is not enough room below.
  useLayoutEffect(() => {
    if (!isOpen || !menuRef.current) return;
    const rect = menuRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const upward = spaceBelow < MENU_MIN_SPACE && rect.top > spaceBelow;
    setPosition({
      upward,
      ...(upward
        ? { bottom: window.innerHeight - rect.top + MENU_GAP }
        : { top: rect.bottom + MENU_GAP }),
      ...(align === 'left'
        ? { left: rect.left }
        : { right: window.innerWidth - rect.right }),
    });
  }, [isOpen, align]);

  // Close on click outside, Escape, scroll or resize (the menu would drift)
  useEffect(() => {
    if (!isOpen) return;
    function handleClickOutside(event: MouseEvent) {
      const target = event.target as Node;
      if (menuRef.current?.contains(target) || popoverRef.current?.contains(target)) return;
      setIsOpen(false);
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setIsOpen(false);
    }
    function handleScroll(event: Event) {
      if (popoverRef.current?.contains(event.target as Node)) return;
      setIsOpen(false);
    }
    const close = () => setIsOpen(false);
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', close);
    };
  }, [isOpen]);

  const visibleItems = items.filter((item) => !item.hidden);

  if (visibleItems.length === 0) {
    return null;
  }

  const getVariantStyles = (variant: ActionMenuItemVariant = 'default', disabled?: boolean) => {
    if (disabled) {
      return 'opacity-40 cursor-not-allowed text-slate-400 dark:text-slate-500';
    }

    switch (variant) {
      case 'primary':
        return 'text-brand-600 dark:text-brand-400 hover:bg-brand-50 dark:hover:bg-brand-950/40';
      case 'info':
        return 'text-sky-600 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/40';
      case 'warning':
        return 'text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40';
      case 'danger':
        return 'text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40';
      case 'default':
      default:
        return 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/80';
    }
  };

  const handleTriggerClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    setIsOpen((prev) => !prev);
  };

  const handleItemClick = (e: React.MouseEvent, item: ActionMenuItem) => {
    e.stopPropagation();
    if (item.disabled) {
      e.preventDefault();
      return;
    }
    setIsOpen(false);
    item.onClick?.();
  };

  return (
    <div
      className={`relative inline-block text-left ${className}`}
      ref={menuRef}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Trigger Button */}
      <button
        type="button"
        onClick={handleTriggerClick}
        className={`${
          triggerClassName ||
          'p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
        } transition-colors focus:outline-none focus:ring-2 focus:ring-brand-500/20`}
        aria-label={ariaLabel}
        aria-haspopup="menu"
        aria-expanded={isOpen}
      >
        {!trigger || trigger === 'ellipsis' ? (
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
              d="M5 12h.01M12 12h.01M19 12h.01M6 12a1 1 0 11-2 0 1 1 0 012 0zm7 0a1 1 0 11-2 0 1 1 0 012 0zm7 0a1 1 0 11-2 0 1 1 0 012 0z"
            />
          </svg>
        ) : (
          trigger
        )}
      </button>

      {/* Popover Menu, in a layer above the page */}
      {isOpen && position && typeof document !== 'undefined' && createPortal(
        <div
          ref={popoverRef}
          style={{ top: position.top, bottom: position.bottom, left: position.left, right: position.right }}
          className={`fixed ${
            position.upward
              ? align === 'left' ? 'origin-bottom-left' : 'origin-bottom-right'
              : align === 'left' ? 'origin-top-left' : 'origin-top-right'
          } min-w-[180px] max-w-xs max-h-[min(420px,calc(100vh-16px))] overflow-y-auto rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xl ring-1 ring-black/5 dark:ring-white/5 py-1 z-[9000] animate-in fade-in zoom-in-95 duration-100 ${menuClassName}`}
          role="menu"
          onClick={(e) => e.stopPropagation()}
        >
          {visibleItems.map((item, index) => {
            const variantClass = getVariantStyles(item.variant, item.disabled);

            return (
              <React.Fragment key={`${item.label}-${index}`}>
                {item.divider && (
                  <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                )}

                {item.href ? (
                  <Link
                    href={item.href}
                    onClick={(e) => handleItemClick(e, item)}
                    title={item.title}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium transition-colors text-left ${variantClass}`}
                    role="menuitem"
                  >
                    {item.icon && <span className="shrink-0">{item.icon}</span>}
                    <span className="truncate">{item.label}</span>
                  </Link>
                ) : (
                  <button
                    type="button"
                    disabled={item.disabled}
                    onClick={(e) => handleItemClick(e, item)}
                    title={item.title}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium transition-colors text-left ${variantClass}`}
                    role="menuitem"
                  >
                    {item.icon && <span className="shrink-0">{item.icon}</span>}
                    <span className="truncate">{item.label}</span>
                  </button>
                )}
              </React.Fragment>
            );
          })}
        </div>,
        document.body,
      )}
    </div>
  );
}

export default ActionMenu;
