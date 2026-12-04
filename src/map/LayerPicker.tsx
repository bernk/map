import { useEffect, useRef, useState } from 'react';
import { Layers, Mountain, X } from 'lucide-react';
import { BASEMAPS, thumbnailUrl } from './basemaps';
import { useSettings } from '../model/settings';

export function LayerPicker() {
  const [open, setOpen] = useState(false);
  const { basemapId, hillshade, terrain3d, set } = useSettings();
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!panel.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="layer-picker" ref={panel}>
      <button
        className={`map-button ${open ? 'active' : ''}`}
        title="Map layers"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <Layers size={20} />
      </button>
      {open && (
        <div className="layer-panel" role="dialog" aria-label="Map layers">
          <div className="layer-panel-header">
            <h3>Base map</h3>
            <button className="icon-button" onClick={() => setOpen(false)} aria-label="Close">
              <X size={16} />
            </button>
          </div>
          <div className="basemap-grid">
            {BASEMAPS.map((b) => (
              <button
                key={b.id}
                className={`basemap-card ${b.id === basemapId ? 'selected' : ''}`}
                onClick={() => set({ basemapId: b.id })}
                title={b.description}
              >
                <img src={thumbnailUrl(b)} alt="" loading="lazy" />
                <span>{b.name}</span>
              </button>
            ))}
          </div>
          <h3>Overlays</h3>
          <label className="toggle-row">
            <span>
              <Mountain size={16} /> Hillshade
            </span>
            <input type="checkbox" checked={hillshade} onChange={(e) => set({ hillshade: e.target.checked })} />
          </label>
          <label className="toggle-row">
            <span>
              <Mountain size={16} /> 3D terrain
            </span>
            <input type="checkbox" checked={terrain3d} onChange={(e) => set({ terrain3d: e.target.checked })} />
          </label>
        </div>
      )}
    </div>
  );
}
