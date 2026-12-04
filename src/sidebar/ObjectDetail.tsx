import { ChevronLeft, Crosshair, Eye, EyeOff, Trash2 } from 'lucide-react';
import { useObjects } from '../model/store';
import { objectsBounds } from '../model/geometry';
import { PALETTE, TYPE_LABELS, type MapObject } from '../model/types';
import { moduleFor } from '../objects/registry';
import { useMap } from '../map/MapContext';

export function ObjectDetail({ obj }: { obj: MapObject }) {
  const map = useMap();
  const { select, updateObject, removeObject, setVisible } = useObjects.getState();
  const mod = moduleFor(obj);
  const Icon = mod.icon;
  const Detail = mod.Detail;

  const zoomTo = () => {
    const b = objectsBounds([obj]);
    if (!map || !b) return;
    if (b[0][0] === b[1][0] && b[0][1] === b[1][1]) map.flyTo({ center: b[0], zoom: Math.max(map.getZoom(), 14) });
    else map.fitBounds(b, { padding: 80, maxZoom: 16 });
  };

  const remove = () => {
    if (confirm(`Delete “${obj.name}”? This can't be undone.`)) removeObject(obj.id);
  };

  return (
    <div className="panel">
      <div className="detail-nav">
        <button className="text-button" onClick={() => select(null)}>
          <ChevronLeft size={18} /> Saved items
        </button>
      </div>
      <div className="panel-scroll">
        <div className="detail-header">
          <span className="object-icon large" style={{ background: obj.color }}>
            <Icon size={18} color="#fff" />
          </span>
          <div className="detail-title">
            <span className="eyebrow">{TYPE_LABELS[obj.type].singular}</span>
            <input
              className="name-input"
              value={obj.name}
              onChange={(e) => updateObject(obj.id, { name: e.target.value })}
              aria-label="Name"
            />
          </div>
        </div>

        <div className="detail-actions">
          <button onClick={zoomTo}>
            <Crosshair size={16} /> Zoom to
          </button>
          <button onClick={() => setVisible(obj.id, !obj.visible)}>
            {obj.visible ? <EyeOff size={16} /> : <Eye size={16} />} {obj.visible ? 'Hide' : 'Show'}
          </button>
          <button className="danger" onClick={remove}>
            <Trash2 size={16} /> Delete
          </button>
        </div>

        {Detail && <Detail obj={obj} />}

        <div className="field">
          <span className="field-label">Color</span>
          <div className="swatches">
            {PALETTE.map((c) => (
              <button
                key={c}
                className={`swatch ${c === obj.color ? 'selected' : ''}`}
                style={{ background: c }}
                onClick={() => updateObject(obj.id, { color: c })}
                aria-label={`Color ${c}`}
              />
            ))}
          </div>
        </div>

        <label className="field">
          <span className="field-label">Notes</span>
          <textarea
            rows={4}
            value={obj.notes ?? ''}
            placeholder="Add notes"
            onChange={(e) => updateObject(obj.id, { notes: e.target.value })}
          />
        </label>

        <dl className="meta">
          {obj.sourceFile && (
            <>
              <dt>Imported from</dt>
              <dd>{obj.sourceFile}</dd>
            </>
          )}
          <dt>Added</dt>
          <dd>{new Date(obj.createdAt).toLocaleString()}</dd>
        </dl>
      </div>
    </div>
  );
}
