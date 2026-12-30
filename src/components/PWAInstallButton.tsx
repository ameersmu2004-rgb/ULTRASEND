import { Download, Share, X } from 'lucide-react';
import { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E6E6E1] bg-white px-3 py-1.5 text-xs font-medium text-[#141413] transition-colors hover:bg-[#F4F4F2] dark:border-[#2E2E2B] dark:bg-[#1C1C1A] dark:text-[#F2F2EE] dark:hover:bg-[#252522]"
      >
        <Download className="h-3.5 w-3.5" />
        Install app
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E6E6E1] bg-white px-3 py-1.5 text-xs font-medium text-[#141413] transition-colors hover:bg-[#F4F4F2] dark:border-[#2E2E2B] dark:bg-[#1C1C1A] dark:text-[#F2F2EE] dark:hover:bg-[#252522]"
        >
          <Share className="h-3.5 w-3.5" />
          Install on iOS
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="ios-install-title"
              className="w-full max-w-sm rounded-2xl border border-[#E6E6E1] bg-white p-6 dark:border-[#2E2E2B] dark:bg-[#1C1C1A]"
            >
              <div className="flex items-start justify-between gap-4">
                <h3
                  id="ios-install-title"
                  className="text-base font-semibold text-[#141413] dark:text-[#F2F2EE]"
                >
                  Add to Home Screen
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close install instructions"
                  className="cursor-pointer rounded-md p-1 text-[#787872] hover:bg-[#F4F4F2] dark:text-[#808078] dark:hover:bg-[#252522]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <ol className="mt-4 space-y-2.5 text-sm text-[#575752] dark:text-[#A8A8A0]">
                <li>1. Tap Share in Safari.</li>
                <li>2. Choose Add to Home Screen.</li>
                <li>3. Tap Add.</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-6 w-full cursor-pointer rounded-lg bg-[#141413] py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#2C2C29] dark:bg-[#F2F2EE] dark:text-[#141413] dark:hover:bg-[#E0E0DA]"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
