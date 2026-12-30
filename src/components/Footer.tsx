import type { AppView } from './Navbar';
import { PWAInstallButton } from './PWAInstallButton';

interface FooterProps {
  onNavigate: (view: AppView) => void;
}

export function Footer({ onNavigate }: FooterProps) {
  return (
    <footer className="border-t border-[#E6E6E1] bg-white dark:border-[#2E2E2B] dark:bg-[#141413]">
      <div className="mx-auto flex max-w-6xl flex-col gap-5 px-4 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <p className="text-xs text-[#787872] dark:text-[#808078]">
          <span className="font-semibold uppercase tracking-wider text-[#141413] dark:text-[#F2F2EE]">
            Ultrasend
          </span>
          {' · '}Direct file sharing between your devices
        </p>

        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-xs text-[#575752] dark:text-[#A8A8A0]">
          <button
            type="button"
            onClick={() => onNavigate('how-it-works')}
            className="cursor-pointer transition-colors hover:text-[#141413] dark:hover:text-[#F2F2EE]"
          >
            How it works
          </button>
          <button
            type="button"
            onClick={() => onNavigate('security')}
            className="cursor-pointer transition-colors hover:text-[#141413] dark:hover:text-[#F2F2EE]"
          >
            Privacy
          </button>
          <button
            type="button"
            onClick={() => onNavigate('help')}
            className="cursor-pointer transition-colors hover:text-[#141413] dark:hover:text-[#F2F2EE]"
          >
            Help
          </button>
          <PWAInstallButton />
        </div>
      </div>
    </footer>
  );
}
