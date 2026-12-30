import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export function OfflineBanner() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-900 shadow-sm dark:border-amber-500/35 dark:bg-[#2A2316] dark:text-amber-200"
    >
      <WifiOff className="h-3.5 w-3.5" />
      <span>You’re offline. Connect to the internet to pair devices.</span>
    </div>
  );
}
