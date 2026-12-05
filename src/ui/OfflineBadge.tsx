import { useSyncExternalStore } from 'react';
import { WifiOff } from 'lucide-react';

const subscribe = (cb: () => void) => {
  addEventListener('online', cb);
  addEventListener('offline', cb);
  return () => {
    removeEventListener('online', cb);
    removeEventListener('offline', cb);
  };
};

/** Says when there's no connection: everything keeps working, but map tiles not seen before can't load. */
export function OfflineBadge() {
  const online = useSyncExternalStore(subscribe, () => navigator.onLine);
  if (online) return null;
  return (
    <div className="offline-badge" title="Your data and edits work as usual. Map areas you haven't viewed before can't load.">
      <WifiOff size={14} /> Offline
    </div>
  );
}
