import { ChevronLeft, Crosshair, Eye, EyeOff, SlidersHorizontal, Trash2 } from 'lucide-react';
import { history, useObjects } from '../model/store';
import { useVisibility } from '../model/visibility';
import { useSettings } from '../model/settings';
import { TagPicker } from './TagPicker';
import { ExportMenu } from './ExportMenu';
import { describeReasons } from './reasons';
import { useSidebarView } from './sidebarView';
import { toast } from '../ui/toasts';
import { undoEntry } from '../ui/undo';
import { PALETTE, TYPE_LABELS, type MapObject } from '../model/types';
import { moduleFor } from '../objects/registry';
import { useMap } from '../map/MapContext';
import { zoomToObjects } from '../map/zoom';

export function ObjectDetail({ obj }: { obj: MapObject }) {
  const map = useMap();
  const { select, updateObject, removeObjects, setVisible } = useObjects.getState();
  const mod = moduleFor(obj);
  const Icon = mod.icon;
  const Detail = mod.Detail;
  const reasons = useVisibility((s) => s.filtered.get(obj.id));
  const tags = useObjects((s) => s.tags);
  const units = useSettings((s) => s.units);

  const zoomTo = () => map && zoomToObjects(map, [obj]);

  // No confirmation dialog: deleting is undoable, and the toast offers Undo right there.
  const remove = () => {
    const entry = removeObjects([obj.id]);
    toast(`Deleted “${obj.name}”`, 'info', 8000, { key: 'history', action: { label: 'Undo', run: () => undoEntry(entry) } });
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
              onChange={(e) => updateObject(obj.id, { name: e.target.value }, { coalesce: `name:${obj.id}` })}
              onBlur={history.seal}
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
          <ExportMenu objects={[obj]} label={false} />
          <button className="danger" onClick={remove} aria-label="Delete" title="Delete">
            <Trash2 size={16} />
          </button>
        </div>

        {reasons && (
          <div className="hidden-reason" role="status">
            <strong>Not on the map:</strong>
            <ul>
              {describeReasons(obj, reasons, tags, units).map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
            <button
              className="text-button"
              onClick={() => {
                select(null);
                useSidebarView.getState().set('filter');
              }}
            >
              <SlidersHorizontal size={14} /> Change the filter
            </button>
          </div>
        )}

        <div className="field">
          <span className="field-label">Tags</span>
          <TagPicker obj={obj} />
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
            onChange={(e) => updateObject(obj.id, { notes: e.target.value }, { coalesce: `notes:${obj.id}` })}
            onBlur={history.seal}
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
