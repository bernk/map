import { useMemo, useState } from 'react';
import { ChevronLeft, Eye, EyeOff, MoreHorizontal, Plus } from 'lucide-react';
import { findTag, useObjects } from '../model/store';
import { attributeCount, filterActive, UNTAGGED, useFilter, type TagState } from '../model/filter';
import { useVisibility } from '../model/visibility';
import { useSettings, type Units } from '../model/settings';
import { OBJECT_TYPES, PALETTE, TYPE_LABELS, type Tag } from '../model/types';
import { Dropdown } from '../ui/Dropdown';
import { toast } from '../ui/toasts';
import { undoEntry } from '../ui/undo';
import { useSidebarView } from './sidebarView';

/** Tag management and the filter that decides what's on the map. */
export function FilterPanel() {
  const objects = useObjects((s) => s.objects);
  const tags = useObjects((s) => s.tags);
  const visibleCount = useVisibility((s) => s.visibleCount);
  const filter = useFilter();
  const units = useSettings((s) => s.units);
  const setView = useSidebarView((s) => s.set);

  const counts = useMemo(() => {
    const c = new Map<string, number>();
    for (const o of objects) {
      if (o.tags.length === 0) c.set(UNTAGGED, (c.get(UNTAGGED) ?? 0) + 1);
      for (const t of o.tags) c.set(t, (c.get(t) ?? 0) + 1);
    }
    return c;
  }, [objects]);
  const sorted = useMemo(() => [...tags].sort((a, b) => a.name.localeCompare(b.name)), [tags]);

  return (
    <div className="panel">
      <div className="detail-nav">
        <button className="text-button" onClick={() => setView('list')}>
          <ChevronLeft size={18} /> Saved items
        </button>
      </div>
      <div className="filter-status">
        <span>
          Showing <strong>{visibleCount.toLocaleString()}</strong> of {objects.length.toLocaleString()} on the map
        </span>
        {filterActive(filter) && (
          <button className="text-button" onClick={filter.clear}>
            Reset filter
          </button>
        )}
      </div>
      <div className="panel-scroll">
        <section className="filter-section">
          <h3>Tags</h3>
          <p className="hint">
            <Eye size={13} /> shows only items with that tag; <EyeOff size={13} /> hides items with it. Hiding wins.
          </p>
          <NewTag />
          <ul className="tag-rows">
            {sorted.map((t) => (
              <TagRow key={t.id} tag={t} count={counts.get(t.id) ?? 0} state={filter.tags[t.id]} />
            ))}
            {(counts.get(UNTAGGED) ?? 0) > 0 && (
              <TagRow tag={{ id: UNTAGGED, name: 'Untagged', createdAt: 0, updatedAt: 0 }} count={counts.get(UNTAGGED)!} state={filter.tags[UNTAGGED]} pseudo />
            )}
          </ul>
          {tags.length === 0 && <p className="muted small">No tags yet. Add tags to items from their details, or to many at once by selecting them.</p>}
        </section>

        <section className="filter-section">
          <h3>
            Attributes {attributeCount(filter) > 0 && <button className="text-button" onClick={filter.clearAttributes}>Clear</button>}
          </h3>
          <div className="field-row">
            <span className="field-label">Type</span>
            <div className="chips">
              {OBJECT_TYPES.map((type) => {
                const on = !filter.hiddenTypes.includes(type);
                return (
                  <button
                    key={type}
                    className={`chip ${on ? 'on' : ''}`}
                    aria-pressed={on}
                    onClick={() =>
                      filter.set({ hiddenTypes: on ? [...filter.hiddenTypes, type] : filter.hiddenTypes.filter((t) => t !== type) })
                    }
                  >
                    {TYPE_LABELS[type].plural}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="field-row">
            <span className="field-label">Date</span>
            <div className="range">
              <input type="date" aria-label="From date" value={filter.from ?? ''} max={filter.to} onChange={(e) => filter.set({ from: e.target.value || undefined })} />
              <span>to</span>
              <input type="date" aria-label="To date" value={filter.to ?? ''} min={filter.from} onChange={(e) => filter.set({ to: e.target.value || undefined })} />
            </div>
          </div>
          <div className="field-row">
            <span className="field-label">Length (tracks and routes)</span>
            <div className="range">
              <LengthInput label="Minimum length" meters={filter.minLength} units={units} onChange={(m) => filter.set({ minLength: m })} />
              <span>to</span>
              <LengthInput label="Maximum length" meters={filter.maxLength} units={units} onChange={(m) => filter.set({ maxLength: m })} />
              <span>{units === 'imperial' ? 'mi' : 'km'}</span>
            </div>
          </div>
          <label className="field-row">
            <span className="field-label">File name contains</span>
            <input className="text-input" value={filter.file ?? ''} placeholder="e.g. 2024" onChange={(e) => filter.set({ file: e.target.value || undefined })} />
          </label>
        </section>
      </div>
    </div>
  );
}

function NewTag() {
  const [name, setName] = useState('');
  const create = () => {
    const n = name.trim();
    if (!n) return;
    if (findTag(n)) toast(`There's already a tag “${findTag(n)!.name}”`, 'info');
    else useObjects.getState().createTag(n);
    setName('');
  };
  return (
    <div className="new-tag">
      <input className="text-input" value={name} placeholder="New tag" aria-label="New tag name" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && create()} />
      <button className="icon-button" onClick={create} disabled={!name.trim()} aria-label="Create tag" title="Create tag">
        <Plus size={16} />
      </button>
    </div>
  );
}

function TagRow({ tag, count, state, pseudo }: { tag: Tag; count: number; state: TagState | undefined; pseudo?: boolean }) {
  const setTag = useFilter((s) => s.setTag);
  const [renaming, setRenaming] = useState(false);
  const toggle = (s: TagState) => setTag(tag.id, state === s ? undefined : s);
  return (
    <li className={`tag-row ${state ?? ''}`}>
      {pseudo ? <span className="tag-dot empty" /> : <span className="tag-dot" style={{ background: tag.color }} />}
      {renaming ? (
        <RenameField tag={tag} done={() => setRenaming(false)} />
      ) : (
        <span className="tag-name" onDoubleClick={() => !pseudo && setRenaming(true)}>
          {tag.name}
        </span>
      )}
      <span className="tag-count">{count.toLocaleString()}</span>
      <button
        className={`icon-button ${state === 'shown' ? 'pressed' : ''}`}
        aria-pressed={state === 'shown'}
        aria-label={`Show only ${tag.name}`}
        title={state === 'shown' ? 'Stop showing only this tag' : `Show only items tagged “${tag.name}” (with any other shown tags)`}
        onClick={() => toggle('shown')}
      >
        <Eye size={16} />
      </button>
      <button
        className={`icon-button ${state === 'hidden' ? 'pressed hide' : ''}`}
        aria-pressed={state === 'hidden'}
        aria-label={`Hide ${tag.name}`}
        title={state === 'hidden' ? 'Stop hiding this tag' : `Hide items tagged “${tag.name}”`}
        onClick={() => toggle('hidden')}
      >
        <EyeOff size={16} />
      </button>
      {pseudo ? <span className="icon-spacer" /> : <TagMenu tag={tag} rename={() => setRenaming(true)} />}
    </li>
  );
}

function RenameField({ tag, done }: { tag: Tag; done: () => void }) {
  const [name, setName] = useState(tag.name);
  const clash = findTag(name);
  const conflict = clash && clash.id !== tag.id ? clash : undefined;
  const save = () => {
    if (conflict) return;
    useObjects.getState().updateTag(tag.id, { name });
    done();
  };
  return (
    <span className="tag-rename">
      <input
        className="text-input"
        autoFocus
        value={name}
        aria-label={`Rename tag ${tag.name}`}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') save();
          if (e.key === 'Escape') done();
        }}
        onBlur={() => !conflict && save()}
      />
      {conflict && (
        <span className="rename-conflict">
          “{conflict.name}” exists.{' '}
          <button
            className="text-button"
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => {
              merge(tag, conflict);
              done();
            }}
          >
            Merge into it
          </button>
        </span>
      )}
    </span>
  );
}

function merge(from: Tag, into: Tag) {
  const entry = useObjects.getState().mergeTags([from.id], into.id);
  toast(`Merged “${from.name}” into “${into.name}”`, 'info', 8000, { key: 'history', action: { label: 'Undo', run: () => undoEntry(entry) } });
}

function TagMenu({ tag, rename }: { tag: Tag; rename: () => void }) {
  const tags = useObjects((s) => s.tags);
  const { updateTag, deleteTags } = useObjects.getState();
  return (
    <Dropdown label={<MoreHorizontal size={16} />} title="Tag options" className="icon-button" align="right" popoverClass="menu">
      {(close) => (
        <>
          <button
            className="menu-item"
            onClick={() => {
              close();
              rename();
            }}
          >
            Rename
          </button>
          <div className="menu-swatches">
            {PALETTE.map((c) => (
              <button
                key={c}
                className={`swatch ${c === tag.color ? 'selected' : ''}`}
                style={{ background: c }}
                aria-label={`Color ${c}`}
                onClick={() => updateTag(tag.id, { color: c })}
              />
            ))}
          </div>
          {tags.length > 1 && (
            <label className="menu-item merge-select">
              Merge into
              <select
                value=""
                onChange={(e) => {
                  const into = tags.find((t) => t.id === e.target.value);
                  if (into) merge(tag, into);
                  close();
                }}
              >
                <option value="" disabled>
                  Choose a tag…
                </option>
                {tags
                  .filter((t) => t.id !== tag.id)
                  .sort((a, b) => a.name.localeCompare(b.name))
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
              </select>
            </label>
          )}
          <button
            className="menu-item danger"
            onClick={() => {
              close();
              const entry = deleteTags([tag.id]);
              toast(`Deleted tag “${tag.name}”`, 'info', 8000, { key: 'history', action: { label: 'Undo', run: () => undoEntry(entry) } });
            }}
          >
            Delete tag
          </button>
        </>
      )}
    </Dropdown>
  );
}

/** A length in the user's units (mi or km), stored in meters. */
function LengthInput({ label, meters, units, onChange }: { label: string; meters: number | undefined; units: Units; onChange: (m: number | undefined) => void }) {
  const unit = units === 'imperial' ? 1609.344 : 1000;
  const shown = meters === undefined ? '' : String(Math.round((meters / unit) * 100) / 100);
  const [text, setText] = useState(shown);
  const [editing, setEditing] = useState(false);
  return (
    <input
      className="text-input num"
      inputMode="decimal"
      aria-label={label}
      value={editing ? text : shown}
      placeholder="any"
      onFocus={() => {
        setText(shown);
        setEditing(true);
      }}
      onBlur={() => setEditing(false)}
      onChange={(e) => {
        setText(e.target.value);
        const v = parseFloat(e.target.value);
        onChange(Number.isFinite(v) && v >= 0 ? v * unit : undefined);
      }}
    />
  );
}
