import {
  ArrowRight,
  Globe,
  Laptop,
  Lock,
  ShieldCheck,
  Smartphone,
  Tablet,
  UploadCloud,
  Zap,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { AppView } from '../components/Navbar';

interface HomePageProps {
  onNavigate: (view: AppView) => void;
  onJoinWithCode: (code: string) => void;
}

export function HomePage({ onNavigate, onJoinWithCode }: HomePageProps) {
  const [heroTab, setHeroTab] = useState<'send' | 'receive'>('send');
  const [codeInput, setCodeInput] = useState('');

  const handleJoinSubmit = (e: FormEvent) => {
    e.preventDefault();
    const clean = codeInput.replace(/\D/g, '');
    if (clean.length !== 6) return;
    onJoinWithCode(clean);
  };

  const devices = [
    { icon: Smartphone, label: 'Android' },
    { icon: Smartphone, label: 'iPhone' },
    { icon: Laptop, label: 'Windows' },
    { icon: Laptop, label: 'Mac' },
    { icon: Tablet, label: 'iPad' },
    { icon: Globe, label: 'Linux' },
  ];

  return (
    <main className="flex flex-1 flex-col">
      {/* Simple, clean hero with working quick-start card */}
      <section className="mx-auto my-auto w-full max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
        <div className="grid items-center gap-12 lg:grid-cols-12 lg:gap-16">
          <div className="lg:col-span-6">
            <h1 className="text-4xl font-bold leading-[1.1] tracking-tight text-[#141413] sm:text-5xl dark:text-[#F2F2EE]">
              Share big files
              <br />
              device to device.
            </h1>

            <p className="mt-5 max-w-md text-base leading-relaxed text-[#575752] dark:text-[#A8A8A0]">
              Send movies, photos, and whole folders straight between your phone and computer. No cloud uploads. No account required.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('workspace')}
                className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#141413] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#2C2C29] dark:bg-[#F2F2EE] dark:text-[#141413] dark:hover:bg-[#E0E0DA]"
              >
                Start sharing
                <ArrowRight className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('how-it-works')}
                className="inline-flex cursor-pointer items-center rounded-lg border border-[#E6E6E1] bg-white px-5 py-2.5 text-sm font-medium text-[#141413] transition-colors hover:bg-[#F4F4F2] dark:border-[#2E2E2B] dark:bg-[#1C1C1A] dark:text-[#F2F2EE] dark:hover:bg-[#252522]"
              >
                How it works
              </button>
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[#575752] dark:text-[#A8A8A0]">
              <span className="inline-flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5" />
                End-to-end encrypted
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5" />
                You approve every file
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Zap className="h-3.5 w-3.5" />
                No file size cap
              </span>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="rounded-2xl border border-[#E6E6E1] bg-white p-5 sm:p-6 dark:border-[#2E2E2B] dark:bg-[#1C1C1A]">
              <div
                role="tablist"
                aria-label="Quick start"
                className="grid grid-cols-2 gap-1 rounded-lg bg-[#F4F4F2] p-1 dark:bg-[#252522]"
              >
                <button
                  role="tab"
                  type="button"
                  aria-selected={heroTab === 'send'}
                  onClick={() => setHeroTab('send')}
                  className={`cursor-pointer rounded-md px-3 py-2 text-xs font-medium transition-colors ${
                    heroTab === 'send'
                      ? 'bg-white text-[#141413] shadow-xs dark:bg-[#141413] dark:text-[#F2F2EE]'
                      : 'text-[#575752] hover:text-[#141413] dark:text-[#A8A8A0] dark:hover:text-[#F2F2EE]'
                  }`}
                >
                  Send files
                </button>
                <button
                  role="tab"
                  type="button"
                  aria-selected={heroTab === 'receive'}
                  onClick={() => setHeroTab('receive')}
                  className={`cursor-pointer rounded-md px-3 py-2 text-xs font-medium transition-colors ${
                    heroTab === 'receive'
                      ? 'bg-white text-[#141413] shadow-xs dark:bg-[#141413] dark:text-[#F2F2EE]'
                      : 'text-[#575752] hover:text-[#141413] dark:text-[#A8A8A0] dark:hover:text-[#F2F2EE]'
                  }`}
                >
                  Join with code
                </button>
              </div>

              {heroTab === 'send' ? (
                <div className="mt-5">
                  <button
                    type="button"
                    onClick={() => onNavigate('workspace')}
                    className="flex w-full cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-[#D4D4CE] bg-[#FAFAF8] px-6 py-12 text-center transition-colors hover:border-[#141413]/40 hover:bg-[#F4F4F2] dark:border-[#40403C] dark:bg-[#141413]/60 dark:hover:border-[#F2F2EE]/40 dark:hover:bg-[#252522]/60"
                  >
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#E6E6E1] bg-white text-[#141413] dark:border-[#2E2E2B] dark:bg-[#252522] dark:text-[#F2F2EE]">
                      <UploadCloud className="h-5 w-5 stroke-[1.7]" />
                    </div>
                    <p className="mt-4 text-sm font-semibold text-[#141413] dark:text-[#F2F2EE]">
                      Open the transfer screen
                    </p>
                    <p className="mt-1 text-xs text-[#787872] dark:text-[#808078]">
                      Get a QR code and pick files to send
                    </p>
                  </button>

                  <div className="mt-5 flex items-center justify-between gap-4 border-t border-[#E6E6E1] pt-4 text-xs text-[#787872] dark:border-[#2E2E2B] dark:text-[#808078]">
                    <span>Pair with QR code or 6-digit number</span>
                    <button
                      type="button"
                      onClick={() => onNavigate('workspace')}
                      className="shrink-0 cursor-pointer font-medium text-[#141413] hover:underline dark:text-[#F2F2EE]"
                    >
                      Open →
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleJoinSubmit} className="mt-5 space-y-4">
                  <div>
                    <label
                      htmlFor="hero-join-code"
                      className="block text-xs font-medium text-[#575752] dark:text-[#A8A8A0]"
                    >
                      Enter the 6-digit code
                    </label>
                    <input
                      id="hero-join-code"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      placeholder="482 910"
                      value={codeInput}
                      onChange={(e) => setCodeInput(e.target.value.replace(/[^\d\s]/g, '').slice(0, 7))}
                      className="mt-2 w-full rounded-xl border border-[#D4D4CE] bg-white px-4 py-4 text-center font-mono text-2xl font-semibold tracking-[0.22em] tabular-nums text-[#141413] placeholder:text-[#A8A8A0] focus:border-[#141413] focus:outline-none dark:border-[#40403C] dark:bg-[#141413] dark:text-[#F2F2EE] dark:placeholder:text-[#575752] dark:focus:border-[#F2F2EE]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={codeInput.replace(/\D/g, '').length !== 6}
                    className="w-full cursor-pointer rounded-lg bg-[#141413] px-4 py-3 text-sm font-medium text-white transition-colors hover:bg-[#2C2C29] disabled:cursor-not-allowed disabled:opacity-40 dark:bg-[#F2F2EE] dark:text-[#141413] dark:hover:bg-[#E0E0DA]"
                  >
                    Connect
                  </button>
                  <p className="text-center text-xs text-[#787872] dark:text-[#808078]">
                    You approve every file before it saves.
                  </p>
                </form>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Quiet browser compatibility strip */}
      <section className="border-t border-[#E6E6E1] bg-white py-5 dark:border-[#2E2E2B] dark:bg-[#181816]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 sm:px-6">
          <p className="text-xs text-[#787872] dark:text-[#808078]">
            Works in your browser on
          </p>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium text-[#141413] dark:text-[#D4D4CC]">
            {devices.map(({ icon: Icon, label }) => (
              <span key={label} className="inline-flex items-center gap-1.5">
                <Icon className="h-3.5 w-3.5 text-[#575752] dark:text-[#A8A8A0]" />
                {label}
              </span>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}
