import { Laptop, Lock, Smartphone } from 'lucide-react';

export function P2PIllustration() {
  return (
    <div
      className="relative overflow-hidden rounded-2xl border border-[#E6E6E1] bg-white px-6 py-10 sm:px-10 sm:py-12 dark:border-[#2E2E2B] dark:bg-[#1C1C1A]"
      aria-label="Illustration showing direct private file transfer from one device to another"
    >
      <div className="mx-auto flex max-w-xl flex-col items-center justify-between gap-8 sm:flex-row sm:gap-6">
        <div className="relative flex flex-col items-center gap-3">
          <div className="animate-wave-slow pointer-events-none absolute -inset-3 rounded-3xl border border-[#141413]/15 dark:border-[#F2F2EE]/15" />
          <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-[#E6E6E1] bg-[#FAFAF8] text-[#141413] dark:border-[#2E2E2B] dark:bg-[#252522] dark:text-[#F2F2EE]">
            <Smartphone className="h-6 w-6 stroke-[1.6]" />
          </div>
          <p className="text-sm font-medium text-[#141413] dark:text-[#F2F2EE]">Phone</p>
        </div>

        <div className="flex w-full flex-1 flex-col items-center gap-3 px-2">
          <div className="flex items-center gap-1.5 text-xs text-[#575752] dark:text-[#A8A8A0]">
            <Lock className="h-3.5 w-3.5" />
            <span>Direct &amp; private</span>
          </div>

          <div className="relative h-6 w-full max-w-[240px] overflow-hidden">
            <div className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-[#D4D4CE] dark:bg-[#40403C]" />
            <div className="animate-packet-forward absolute top-1/2 left-0 -mt-1.5 h-2.5 w-6 rounded-sm bg-[#141413] dark:bg-[#F2F2EE]" />
            <div className="animate-packet-forward-delay absolute top-1/2 left-0 -mt-1.5 h-2.5 w-4 rounded-sm bg-[#575752] dark:bg-[#A8A8A0]" />
          </div>
        </div>

        <div className="relative flex flex-col items-center gap-3">
          <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-[#E6E6E1] bg-[#FAFAF8] text-[#141413] dark:border-[#2E2E2B] dark:bg-[#252522] dark:text-[#F2F2EE]">
            <Laptop className="h-6 w-6 stroke-[1.6]" />
          </div>
          <p className="text-sm font-medium text-[#141413] dark:text-[#F2F2EE]">Laptop</p>
        </div>
      </div>
    </div>
  );
}
