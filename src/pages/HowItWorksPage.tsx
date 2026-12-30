import { ArrowRight } from 'lucide-react';
import type { AppView } from '../components/Navbar';
import { P2PIllustration } from '../components/P2PIllustration';

interface HowItWorksPageProps {
  onNavigate: (view: AppView) => void;
}

export function HowItWorksPage({ onNavigate }: HowItWorksPageProps) {
  const steps = [
    {
      num: '01',
      title: 'Open Ultrasend on both devices',
      body: 'No app install or account needed. Just open the site in your browser on your phone, tablet, or computer.',
    },
    {
      num: '02',
      title: 'Connect with a code or QR scan',
      body: 'Tap "Get pairing code" on one device. Scan the QR code with the other, open the link, or type the 6-digit number.',
    },
    {
      num: '03',
      title: 'Drop your files and hit send',
      body: 'Pick photos, videos, archives, or entire folders. The other device approves the file and saves it straight to disk.',
    },
  ];

  return (
    <main className="mx-auto max-w-4xl px-4 py-14 sm:px-6 sm:py-20">
      <div className="max-w-xl">
        <h1 className="text-3xl font-bold tracking-tight text-[#141413] sm:text-4xl dark:text-[#F2F2EE]">
          How it works
        </h1>
        <p className="mt-3 text-base leading-relaxed text-[#575752] dark:text-[#A8A8A0]">
          Three simple steps to send files straight between your devices.
        </p>
      </div>

      <div className="mt-10">
        <P2PIllustration />
      </div>

      <div className="mt-12 divide-y divide-[#E6E6E1] border-y border-[#E6E6E1] dark:divide-[#2E2E2B] dark:border-[#2E2E2B]">
        {steps.map((step) => (
          <div key={step.num} className="grid gap-2 py-7 sm:grid-cols-12 sm:gap-8">
            <p className="font-mono text-sm font-medium text-[#787872] sm:col-span-1 dark:text-[#808078]">
              {step.num}
            </p>
            <div className="sm:col-span-11">
              <h2 className="text-base font-semibold text-[#141413] dark:text-[#F2F2EE]">
                {step.title}
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-[#575752] dark:text-[#A8A8A0]">
                {step.body}
              </p>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-10">
        <button
          type="button"
          onClick={() => onNavigate('workspace')}
          className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#141413] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#2C2C29] dark:bg-[#F2F2EE] dark:text-[#141413] dark:hover:bg-[#E0E0DA]"
        >
          Send files
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    </main>
  );
}
