import { useEffect, useMemo } from 'react';
import { Crosshair, Eye, EyeOff, Palette, Tag as TagIcon, Trash2, X } from 'lucide-react';
import { useObjects } from '../model/store';
import { useSelection } from '../model/selection';
import { PALETTE, type MapObject, type Tag } from '../model/types';
import { useMap } from '../map/MapContext';
import { zoomToObjects } from '../map/zoom';
import { Dropdown } from '../ui/Dropdown';
import { toast } from '../ui/toasts';
import { undoEntry } from '../ui/undo';
import { TagChip, TagInput } from './TagPicker';
import { useListed } from './ObjectList';
import { ExportMenu } from './ExportMenu';

/** Actions on the multi-selection; each is one undo step. */
export function BatchBar() {
  const ids = useSelection((s) => s.ids);
  const objects = useObjects((s) => s.objects);
  const tags = useObjects((s) => s.tags);
  const map = useMap();
  const selected = useMemo(() => objects.filter((o) => ids.has(o.id)), [objects, ids]);
  const n = selected.length;
  const { updateObjects, removeObjects } = useObjects.getState();
  const sel = useSelection.getState();
  const idList = () => selected.map((o) => o.id);
  const what = n === 1 ? `“${selected[0].name}”` : `${n.toLocaleString()} items`;
  const listed = useListed((s) => s.ids);

  // Escape leaves selection mode (unless it's closing something else first, like a menu or a field).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key !== 'Escape' || e.defaultPrevented || t?.closest('input, textarea, select, .popover')) return;
      useSelection.getState().clear();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="batch-bar" role="toolbar" aria-label="Selected items">
      <div className="batch-head">
        <strong>{n === 0 ? 'Select items' : `${n.toLocaleString()} selected`}</strong>
        {listed.length > 0 && n < listed.length && (
          <button className="text-button" onClick={() => sel.add(listed)}>
            Select all {listed.length.toLocaleString()}
          </button>
        )}
        {n > 0 && (
          <button className="text-button" onClick={() => sel.set([])}>
            None
          </button>
        )}
        <button className="icon-button" title="Stop selecting (Esc)" aria-label="Stop selecting" onClick={sel.clear}>
          <X size={16} />
        </button>
      </div>
      {n === 0 ? (
        <p className="batch-hint">Tap items to select them. On a computer, Shift-click selects a range, and Shift-drag on the map selects what's in a box.</p>
      ) : (
        <div className="batch-actions">
          <Dropdown label={<><TagIcon size={16} /> Tag</>} className="tool-button" up popoverClass="batch-tags">
            {() => <BatchTags selected={selected} tags={tags} />}
          </Dropdown>
          <Dropdown label={<><Palette size={16} /> Color</>} className="tool-button" up popoverClass="menu">
            {(close) => (
              <div className="menu-swatches">
                {PALETTE.map((c) => (
                  <button
                    key={c}
                    className="swatch"
                    style={{ background: c }}
                    aria-label={`Color ${c}`}
                    onClick={() => {
                      updateObjects(idList(), { color: c });
                      close();
                    }}
                  />
                ))}
              </div>
            )}
          </Dropdown>
          <button className="tool-button" onClick={() => updateObjects(idList(), { visible: true })} title="Show on map">
            <Eye size={16} /> Show
          </button>
          <button className="tool-button" onClick={() => updateObjects(idList(), { visible: false })} title="Hide on map">
            <EyeOff size={16} /> Hide
          </button>
          <button className="tool-button" onClick={() => map && zoomToObjects(map, selected)} title="Zoom to selected" aria-label="Zoom to selected">
            <Crosshair size={16} />
          </button>
          <ExportMenu objects={selected} up />
          <button
            className="tool-button danger"
            title="Delete"
            aria-label="Delete selected"
            onClick={() => {
              const entry = removeObjects(idList());
              toast(`Deleted ${what}`, 'info', 8000, { key: 'history', action: { label: 'Undo', run: () => undoEntry(entry) } });
            }}
          >
            <Trash2 size={16} />
          </button>
        </div>
      )}
    </div>
  );
}

/** Add a tag to every selected item, or remove one from all of them. */
function BatchTags({ selected, tags }: { selected: MapObject[]; tags: Tag[] }) {
  const { editTags } = useObjects.getState();
  const ids = selected.map((o) => o.id);
  const counts = new Map<string, number>();
  for (const o of selected) for (const t of o.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
  const present = tags.filter((t) => counts.has(t.id)).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <>
      <TagInput
        autoFocus
        placeholder="Add a tag to all"
        exclude={tags.filter((t) => counts.get(t.id) === selected.length).map((t) => t.id)}
        onPick={(p) => editTags(ids, 'id' in p ? { add: [p.id] } : { addNames: [p.name] })}
      />
      {present.length > 0 && (
        <div className="batch-present">
          <span className="field-label">On the selected items</span>
          {present.map((t) => (
            <div key={t.id} className="batch-tag">
              <TagChip tag={t} />
              <span className="muted small">{counts.get(t.id) === selected.length ? 'all' : `${counts.get(t.id)} of ${selected.length}`}</span>
              <button className="text-button" onClick={() => editTags(ids, { remove: [t.id] })}>
                Remove
              </button>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
