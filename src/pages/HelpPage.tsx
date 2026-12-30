export function HelpPage() {
  const faqs = [
    {
      q: 'How do I get the fastest speed?',
      a: 'Keep both devices on the same Wi-Fi network (5 GHz if available) and keep both browser tabs open until the transfer finishes.',
    },
    {
      q: 'Can I send very large files like 10 GB or 20 GB movies?',
      a: 'Yes. On desktop Chrome, Edge, Brave, and Opera, files save straight to your drive so your browser doesn’t run out of memory.',
    },
    {
      q: 'What if one device is on mobile data and the other is on Wi-Fi?',
      a: 'Most networks still connect directly. If a strict firewall blocks the connection, a relay server configured by the site owner keeps the transfer working.',
    },
    {
      q: 'Why does the Install prompt show a long .run.app address?',
      a: 'That address is added by your browser as a security check while the site is hosted on a preview link. Once the site is published on its own custom domain, your browser will show that clean domain name instead.',
    },
    {
      q: 'Are any files saved on a server?',
      a: 'No. Files go straight from one device to the other and are never uploaded or saved online.',
    },
  ];

  return (
    <main className="mx-auto max-w-3xl px-4 py-14 sm:px-6 sm:py-20">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-[#141413] sm:text-4xl dark:text-[#F2F2EE]">
          Help
        </h1>
        <p className="mt-3 text-base leading-relaxed text-[#575752] dark:text-[#A8A8A0]">
          Quick answers for smooth transfers.
        </p>
      </div>

      <div className="mt-10 divide-y divide-[#E6E6E1] border-y border-[#E6E6E1] dark:divide-[#2E2E2B] dark:border-[#2E2E2B]">
        {faqs.map((faq) => (
          <div key={faq.q} className="py-6">
            <h2 className="text-base font-semibold text-[#141413] dark:text-[#F2F2EE]">
              {faq.q}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#575752] dark:text-[#A8A8A0]">
              {faq.a}
            </p>
          </div>
        ))}
      </div>
    </main>
  );
}
