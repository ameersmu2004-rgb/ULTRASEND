import { Moon, Sun } from 'lucide-react';
import type { ThemeMode } from '../hooks/useTheme';

export type AppView = 'home' | 'workspace' | 'how-it-works' | 'security' | 'help';

interface NavbarProps {
  currentView: AppView;
  onNavigate: (view: AppView) => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  isConnected: boolean;
}

export function Navbar({ currentView, onNavigate, theme, onToggleTheme, isConnected }: NavbarProps) {
  const navItems: Array<{ id: AppView; label: string }> = [
    { id: 'how-it-works', label: 'How it works' },
    { id: 'security', label: 'Privacy' },
    { id: 'help', label: 'Help' },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-[#E6E6E1] bg-white/95 backdrop-blur-sm dark:border-[#2E2E2B] dark:bg-[#141413]/95">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:gap-8 sm:px-6">
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="shrink-0 cursor-pointer whitespace-nowrap text-sm font-bold tracking-wider uppercase text-[#141413] transition-opacity hover:opacity-75 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#141413] dark:text-[#F2F2EE] dark:focus-visible:outline-[#F2F2EE]"
        >
          Ultrasend
        </button>

        <nav aria-label="Primary navigation" className="hidden items-center gap-7 md:flex">
          {navItems.map((item) => {
            const active = currentView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`shrink-0 cursor-pointer whitespace-nowrap text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#141413] dark:focus-visible:outline-[#F2F2EE] ${
                  active
                    ? 'font-medium text-[#141413] dark:text-[#F2F2EE]'
                    : 'text-[#575752] hover:text-[#141413] dark:text-[#A8A8A0] dark:hover:text-[#F2F2EE]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={theme === 'dark' ? 'Light theme' : 'Dark theme'}
            className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[#E6E6E1] bg-white text-[#575752] transition-colors hover:bg-[#F4F4F2] hover:text-[#141413] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#141413] dark:border-[#2E2E2B] dark:bg-[#1C1C1A] dark:text-[#A8A8A0] dark:hover:bg-[#252522] dark:hover:text-[#F2F2EE]"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={() => onNavigate('workspace')}
            className="shrink-0 cursor-pointer whitespace-nowrap rounded-lg bg-[#141413] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#2C2C29] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#141413] dark:bg-[#F2F2EE] dark:text-[#141413] dark:hover:bg-[#E0E0DA]"
          >
            {currentView === 'workspace'
              ? isConnected
                ? 'Connected'
                : 'Transfer'
              : 'Send files'}
          </button>
        </div>
      </div>

      <nav
        aria-label="Mobile navigation"
        className="flex items-center justify-center gap-6 border-t border-[#E6E6E1] px-4 py-2 text-xs md:hidden dark:border-[#2E2E2B]"
      >
        {navItems.map((item) => {
          const active = currentView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`whitespace-nowrap transition-colors ${
                active
                  ? 'font-medium text-[#141413] dark:text-[#F2F2EE]'
                  : 'text-[#575752] dark:text-[#A8A8A0]'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
