import { useEffect, useRef, useState } from 'react';
import { Settings } from 'lucide-react';
import { useSettings, type CoordFormat, type Units } from '../model/settings';
import { useObjects } from '../model/store';
import { downloadBackup, exportObjects } from '../export/exportFiles';
import { useImportFiles } from '../import/useImportFiles';

export function SettingsMenu() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const { units, coordFormat, set } = useSettings();
  const count = useObjects((s) => s.objects.length);
  const restoreInput = useRef<HTMLInputElement>(null);
  const importFiles = useImportFiles();
  const all = () => useObjects.getState().objects;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  return (
    <div className="menu-anchor" ref={ref}>
      <button className="icon-button on-dark" title="Settings" onClick={() => setOpen((o) => !o)}>
        <Settings size={18} />
      </button>
      {open && (
        <div className="popover settings-popover">
          <label>
            Units
            <select value={units} onChange={(e) => set({ units: e.target.value as Units })}>
              <option value="imperial">Imperial (mi, ft)</option>
              <option value="metric">Metric (km, m)</option>
            </select>
          </label>
          <label>
            Coordinates
            <select value={coordFormat} onChange={(e) => set({ coordFormat: e.target.value as CoordFormat })}>
              <option value="dd">Decimal degrees</option>
              <option value="dms">Degrees, minutes, seconds</option>
            </select>
          </label>
          <div className="settings-section">
            <span className="field-label">Your library</span>
            <button className="menu-item" disabled={!count} onClick={() => (setOpen(false), downloadBackup())}>
              Back up everything…
            </button>
            <button className="menu-item" onClick={() => restoreInput.current?.click()}>
              Restore from a backup…
            </button>
            <button className="menu-item" disabled={!count} onClick={() => (setOpen(false), exportObjects(all(), 'gpx', `Waymark library ${new Date().toISOString().slice(0, 10)}`))}>
              Export all as GPX
            </button>
            <button className="menu-item" disabled={!count} onClick={() => (setOpen(false), exportObjects(all(), 'geojson', `Waymark library ${new Date().toISOString().slice(0, 10)}`))}>
              Export all as GeoJSON
            </button>
            <p className="muted small">
              A backup keeps everything, including tags, colors and notes. Restoring adds what's missing and never removes anything.
            </p>
            <input
              ref={restoreInput}
              type="file"
              hidden
              accept=".gz,.json,application/gzip,application/json"
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                e.target.value = '';
                setOpen(false);
                if (files.length) importFiles(files);
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
