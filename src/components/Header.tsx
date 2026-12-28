import { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { ChevronDown, LogOut, RotateCcw } from 'lucide-react';

export type StudioTab = 'tts' | 'stt' | 'history';

interface HeaderProps {
  activeTab: StudioTab;
  onTabChange: (tab: StudioTab) => void;
  historyCount: number;
  onResetCurrent: () => void;
  user: User;
  onSignOut: () => void;
}

export function Header({
  activeTab,
  onTabChange,
  historyCount,
  onResetCurrent,
  user,
  onSignOut,
}: HeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [menuOpen]);

  const navItems: { id: StudioTab; label: string }[] = [
    { id: 'tts', label: 'نووسین بۆ دەنگ' },
    { id: 'stt', label: 'دەنگ بۆ نووسین' },
    { id: 'history', label: historyCount > 0 ? `مێژوو (${historyCount})` : 'مێژوو' },
  ];

  const displayName = user.displayName || user.email?.split('@')[0] || 'هەژمار';
  const initial = displayName.trim().charAt(0).toUpperCase() || 'U';
  const safePhoto =
    user.photoURL && /^https?:\/\//i.test(user.photoURL) ? user.photoURL : '';

  return (
    <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#0B1020]/92 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-[1280px] items-center justify-between gap-4 px-4 sm:h-16 sm:gap-8 sm:px-6 lg:px-8">
        {/* Zone 1: Single-line brand wordmark */}
        <button
          type="button"
          onClick={() => onTabChange('tts')}
          className="flex shrink-0 items-center gap-2.5 whitespace-nowrap rounded-lg py-1 text-[#F4F7FB] transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#22C58B]"
          aria-label="دەنگساز — سەرەکی"
        >
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
            className="shrink-0"
          >
            <rect x="3" y="9" width="3" height="6" rx="1.5" fill="#22C58B" />
            <rect x="8.25" y="4.5" width="3" height="15" rx="1.5" fill="#22C58B" />
            <rect x="13.5" y="7" width="3" height="10" rx="1.5" fill="#70A7FF" />
            <rect x="18.75" y="9.5" width="3" height="5" rx="1.5" fill="#22C58B" opacity="0.7" />
          </svg>
          <span className="font-display text-lg font-bold tracking-tight whitespace-nowrap">
            دەنگساز
          </span>
        </button>

        {/* Zone 2: Clean single-line text nav links */}
        <nav aria-label="بەشەکانی ستۆدیۆ" className="hidden items-center gap-7 md:flex">
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onTabChange(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative shrink-0 whitespace-nowrap py-2 text-sm font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#22C58B] ${
                  isActive ? 'text-[#F4F7FB]' : 'text-[#9BA8BC] hover:text-[#F4F7FB]'
                }`}
              >
                {item.label}
                <span
                  aria-hidden="true"
                  className={`absolute inset-x-0 -bottom-[17px] h-[2px] rounded-full bg-[#22C58B] transition-opacity duration-150 ${
                    isActive ? 'opacity-100' : 'opacity-0'
                  }`}
                />
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single compact account menu */}
        <div className="relative shrink-0" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            aria-label="مێنووی هەژمار"
            className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-white/[0.1] bg-[#151D30] py-1.5 pr-2 pl-2.5 text-xs font-medium text-[#F4F7FB] transition-colors duration-150 hover:border-[#22C58B]/50 hover:bg-[#1D2940] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#22C58B] sm:text-sm"
          >
            {safePhoto ? (
              <img
                src={safePhoto}
                alt=""
                referrerPolicy="no-referrer"
                className="h-6 w-6 shrink-0 rounded-full object-cover"
              />
            ) : (
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#22C58B]/20 text-[11px] font-bold text-[#22C58B]">
                {initial}
              </span>
            )}
            <span className="hidden max-w-[110px] truncate sm:inline">{displayName}</span>
            <ChevronDown className="h-3.5 w-3.5 text-[#9BA8BC]" aria-hidden="true" />
          </button>

          {menuOpen && (
            <div
              role="menu"
              className="absolute left-0 mt-2 w-64 rounded-xl border border-white/[0.1] bg-[#151D30] p-2 shadow-xl shadow-black/40"
            >
              <div className="border-b border-white/[0.08] px-3 py-2.5">
                <p className="truncate text-sm font-semibold text-[#F4F7FB]">{displayName}</p>
                {user.email && (
                  <p className="mt-0.5 truncate font-mono text-[11px] text-[#9BA8BC]" dir="ltr">
                    {user.email}
                  </p>
                )}
              </div>
              <div className="mt-1 flex flex-col gap-0.5">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onResetCurrent();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-right text-xs font-medium text-[#F4F7FB] transition-colors hover:bg-[#1D2940] sm:text-sm"
                >
                  <RotateCcw className="h-4 w-4 shrink-0 text-[#22C58B]" aria-hidden="true" />
                  <span>دەستپێکی نوێ</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onSignOut();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-right text-xs font-medium text-[#FF7B83] transition-colors hover:bg-[#FF7B83]/10 sm:text-sm"
                >
                  <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>چوونە دەرەوە</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Compact mobile navigation row */}
      <nav
        aria-label="بەشەکان بۆ مۆبایل"
        className="flex border-t border-white/[0.06] px-2 md:hidden"
      >
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onTabChange(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative flex-1 whitespace-nowrap px-2 py-2.5 text-center text-xs font-medium transition-colors ${
                isActive ? 'text-[#22C58B]' : 'text-[#9BA8BC]'
              }`}
            >
              {item.label}
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-4 bottom-0 h-[2px] rounded-full bg-[#22C58B]"
                />
              )}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
