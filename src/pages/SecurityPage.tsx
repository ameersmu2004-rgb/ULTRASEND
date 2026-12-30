export function SecurityPage() {
  const guarantees = [
    {
      title: 'No cloud storage',
      body: 'Your files move directly from one device to the other. Our server only helps the two devices find each other and never stores your files.',
    },
    {
      title: 'Encrypted in transit',
      body: 'Every transfer is encrypted end-to-end between the two browsers while files are moving across Wi-Fi or the internet.',
    },
    {
      title: 'Private 2-device rooms',
      body: 'Pairing codes are temporary, expire automatically, and only allow two devices in at a time.',
    },
    {
      title: 'You approve every file',
      body: 'Nothing downloads automatically. The receiving device sees the file name and size and chooses whether to accept.',
    },
  ];

  return (
    <main className="mx-auto max-w-4xl px-4 py-14 sm:px-6 sm:py-20">
      <div className="max-w-xl">
        <h1 className="text-3xl font-bold tracking-tight text-[#141413] sm:text-4xl dark:text-[#F2F2EE]">
          Privacy
        </h1>
        <p className="mt-3 text-base leading-relaxed text-[#575752] dark:text-[#A8A8A0]">
          No accounts, no uploads, and no file copies left behind on a server.
        </p>
      </div>

      <div className="mt-10 grid gap-5 sm:grid-cols-2">
        {guarantees.map((item) => (
          <div
            key={item.title}
            className="rounded-2xl border border-[#E6E6E1] bg-white p-6 dark:border-[#2E2E2B] dark:bg-[#1C1C1A]"
          >
            <h2 className="text-base font-semibold text-[#141413] dark:text-[#F2F2EE]">
              {item.title}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#575752] dark:text-[#A8A8A0]">
              {item.body}
            </p>
          </div>
        ))}
      </div>
    </main>
  );
}
