import { AlertTriangle } from 'lucide-react';
import { useObjects } from '../model/store';

/**
 * A persistent warning when edits aren't being saved: the database can't be opened, or writes keep failing.
 * Data loss must never be silent.
 */
export function StorageBanner() {
  const storageError = useObjects((s) => s.storageError);
  const save = useObjects((s) => s.saveStatus);
  const message =
    storageError ??
    (save.state === 'error'
      ? `Couldn't save your latest changes (${describe(save.error)}). Retrying… Don't close this page yet.`
      : null);
  if (!message) return null;
  return (
    <div className="storage-banner" role="alert">
      <AlertTriangle size={16} />
      <span>{message}</span>
    </div>
  );
}

function describe(err: Error): string {
  if (err.name === 'QuotaExceededError') return 'this device is out of storage space';
  return err.message || err.name;
}
