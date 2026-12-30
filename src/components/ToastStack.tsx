import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import type { ToastNotification } from '../hooks/useUltraSend';

interface ToastStackProps {
  toasts: ToastNotification[];
  onDismiss: (id: number) => void;
}

export function ToastStack({ toasts, onDismiss }: ToastStackProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-full max-w-sm flex-col gap-2"
    >
      {toasts.map((toast) => {
        const Icon =
          toast.tone === 'success'
            ? CheckCircle2
            : toast.tone === 'error'
              ? AlertCircle
              : Info;
        const iconClass =
          toast.tone === 'success'
            ? 'text-emerald-700 dark:text-emerald-400'
            : toast.tone === 'error'
              ? 'text-rose-700 dark:text-rose-400'
              : 'text-[#575752] dark:text-[#A8A8A0]';

        return (
          <div
            key={toast.id}
            className="animate-fade-up pointer-events-auto flex items-start gap-3 rounded-xl border border-[#E6E6E1] bg-white p-3.5 shadow-sm dark:border-[#2E2E2B] dark:bg-[#252522] dark:text-[#F2F2EE]"
          >
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconClass}`} />
            <p className="flex-1 text-xs leading-relaxed text-[#575752] dark:text-[#D4D4CC]">
              {toast.message}
            </p>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
              className="cursor-pointer rounded p-0.5 text-[#787872] hover:text-[#141413] dark:text-[#808078] dark:hover:text-[#F2F2EE]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
