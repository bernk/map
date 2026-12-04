import { useEffect, useRef, useState } from 'react';
import { Settings } from 'lucide-react';
import { useSettings, type CoordFormat, type Units } from '../model/settings';

export function SettingsMenu() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const { units, coordFormat, set } = useSettings();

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
        </div>
      )}
    </div>
  );
}
