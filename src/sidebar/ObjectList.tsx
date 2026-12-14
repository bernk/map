import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownUp, Check, ChevronDown, Eye, EyeOff, FileUp, ListChecks, Search, SlidersHorizontal, X } from 'lucide-react';
import { create } from 'zustand';
import type { LngLatBounds } from 'maplibre-gl';
import { useObjects } from '../model/store';
import { useSettings, type ListSort, type Units } from '../model/settings';
import { filterActive, useFilter } from '../model/filter';
import { useVisibility } from '../model/visibility';
import { selectingNow, useSelection } from '../model/selection';
import { isPath, OBJECT_TYPES, TYPE_LABELS, type MapObject, type ObjectType } from '../model/types';
import { moduleFor, OBJECT_MODULES } from '../objects/registry';
import { acceptAttribute } from '../import/importers';
import { useImportFiles } from '../import/useImportFiles';
import { useMap } from '../map/MapContext';
import { zoomToObjects } from '../map/zoom';
import { isNarrow } from '../ui/viewport';
import { Dropdown } from '../ui/Dropdown';
import { describeReasons } from './reasons';
import { SORT_LABELS, sortObjects } from './listOrder';
import { useSidebarView } from './sidebarView';
import { useRememberedScroll, useVirtualRows } from './useVirtualRows';

const ROW_H = 54;
const HEADER_H = 38;
const FOOTER_H = 64;
const listScroll = { top: 0 };

/** List state that outlives the list (it unmounts while an item's details are open). */
const useListState = create<{
  query: string;
  collapsed: Partial<Record<ObjectType, boolean>>;
  /** Also list items the filter hides (dimmed, with the reason). */
  showFiltered: boolean;
}>()(() => ({ query: '', collapsed: {}, showFiltered: false }));

type Row =
  | { kind: 'header'; type: ObjectType; count: number }
  | { kind: 'item'; obj: MapObject; filtered: boolean }
  | { kind: 'footer'; hidden: number };

/** The list's item ids in display order, for Shift-click ranges. */
let currentOrder: string[] = [];
/** Ids of everything the list shows (collapsed groups included), for "Select all". */
export const useListed = create<{ ids: string[] }>()(() => ({ ids: [] }));

/** The map's bounds while "only in map view" is on. */
function useViewBounds(enabled: boolean): LngLatBounds | null {
  const map = useMap();
  const [bounds, setBounds] = useState<LngLatBounds | null>(null);
  useEffect(() => {
    if (!map || !enabled) return setBounds(null);
    const update = () => setBounds(map.getBounds());
    update();
    map.on('moveend', update);
    return () => void map.off('moveend', update);
  }, [map, enabled]);
  return bounds;
}

function inBounds(o: MapObject, b: LngLatBounds): boolean {
  if (isPath(o)) {
    const [w, s, e, n] = o.summary.bbox;
    return w <= b.getEast() && e >= b.getWest() && s <= b.getNorth() && n >= b.getSouth();
  }
  return b.contains([o.lon, o.lat]);
}

export function ObjectList() {
  const objects = useObjects((s) => s.objects);
  const tags = useObjects((s) => s.tags);
  const hydrated = useObjects((s) => s.hydrated);
  const filtered = useVisibility((s) => s.filtered);
  const visibleCount = useVisibility((s) => s.visibleCount);
  const filtering = useFilter(filterActive);
  const { query, collapsed, showFiltered } = useListState();
  const { units, listSort, listInView, set } = useSettings();
  const selecting = useSelection(selectingNow);
  const selectMode = useSelection((s) => s.active);
  const selectedIds = useSelection((s) => s.ids);
  const fileInput = useRef<HTMLInputElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const importFiles = useImportFiles();
  const bounds = useViewBounds(listInView);

  const tagNames = useMemo(() => new Map(tags.map((t) => [t.id, t.name])), [tags]);

  const { groups, hiddenCount } = useMemo(() => {
    const q = query.trim().toLowerCase();
    const qTags = q ? new Set(tags.filter((t) => t.name.toLowerCase().includes(q)).map((t) => t.id)) : null;
    let hiddenCount = 0;
    const matches: MapObject[] = [];
    for (const o of objects) {
      if (q && !o.name.toLowerCase().includes(q) && !o.tags.some((t) => qTags!.has(t))) continue;
      if (bounds && !inBounds(o, bounds)) continue;
      if (filtered.has(o.id)) {
        hiddenCount++;
        if (!showFiltered) continue;
      }
      matches.push(o);
    }
    const sorted = sortObjects(matches, listSort);
    const groups = OBJECT_TYPES.map((type) => ({ type, items: sorted.filter((o) => o.type === type) })).filter((g) => g.items.length > 0);
    return { groups, hiddenCount };
  }, [objects, tags, query, bounds, filtered, showFiltered, listSort]);

  // One flat list of group headers and items, rendered a window at a time.
  const rows = useMemo(() => {
    const out: Row[] = [];
    for (const { type, items } of groups) {
      out.push({ kind: 'header', type, count: items.length });
      if (!collapsed[type]) for (const obj of items) out.push({ kind: 'item', obj, filtered: filtered.has(obj.id) });
    }
    if (hiddenCount > 0) out.push({ kind: 'footer', hidden: hiddenCount });
    return out;
  }, [groups, collapsed, filtered, hiddenCount]);
  currentOrder = useMemo(() => rows.flatMap((r) => (r.kind === 'item' ? [r.obj.id] : [])), [rows]);
  const matches = useMemo(() => groups.flatMap((g) => g.items.map((o) => o.id)), [groups]);
  useEffect(() => useListed.setState({ ids: matches }), [matches]);

  const heights = useMemo(() => rows.map((r) => (r.kind === 'header' ? HEADER_H : r.kind === 'footer' ? FOOTER_H : ROW_H)), [rows]);
  const { total, first, last, offsetOf } = useVirtualRows(scroller, heights);
  useRememberedScroll(scroller, listScroll);

  const setQuery = (query: string) => useListState.setState({ query });
  const searching = query.trim() !== '';

  return (
    <div className="panel">
      <div className="panel-toolbar">
        <div className="search">
          <Search size={15} />
          <input placeholder="Search names and tags" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search" />
          {query && (
            <button className="icon-button" onClick={() => setQuery('')} aria-label="Clear search">
              <X size={14} />
            </button>
          )}
        </div>
        <button className="primary-button" onClick={() => fileInput.current?.click()}>
          <FileUp size={16} /> Import
        </button>
        <input
          ref={fileInput}
          type="file"
          multiple
          hidden
          accept={acceptAttribute()}
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = '';
            if (files.length) importFiles(files);
          }}
        />
      </div>

      {objects.length > 0 && (
        <div className="list-bar">
          <span className={`showing ${filtering ? 'filtering' : ''}`} title="Items on the map">
            {filtering || visibleCount < objects.length ? (
              <>
                Showing <strong>{visibleCount.toLocaleString()}</strong> of {objects.length.toLocaleString()}
              </>
            ) : (
              <>{objects.length.toLocaleString()} items</>
            )}
          </span>
          <Dropdown label={<ArrowDownUp size={16} />} title="Sort" className="icon-button" align="right" popoverClass="menu">
            {(close) => (
              <>
                {(Object.keys(SORT_LABELS) as ListSort[]).map((k) => (
                  <button
                    key={k}
                    className="menu-item"
                    aria-checked={listSort === k}
                    role="menuitemradio"
                    onClick={() => {
                      set({ listSort: k });
                      close();
                    }}
                  >
                    <Check size={14} className={listSort === k ? '' : 'invisible'} /> {SORT_LABELS[k]}
                  </button>
                ))}
                <hr />
                <label className="menu-item">
                  <input type="checkbox" checked={listInView} onChange={(e) => set({ listInView: e.target.checked })} /> Only items in the map view
                </label>
              </>
            )}
          </Dropdown>
          <button
            className={`icon-button ${filtering ? 'pressed' : ''}`}
            title="Tags and filter"
            aria-label="Tags and filter"
            onClick={() => useSidebarView.getState().set('filter')}
          >
            <SlidersHorizontal size={16} />
          </button>
          <button
            className={`icon-button ${selectMode ? 'pressed' : ''}`}
            title={selectMode ? 'Stop selecting' : 'Select items (or Shift- or Cmd/Ctrl-click them)'}
            aria-label="Select"
            aria-pressed={selectMode}
            onClick={() => (selectMode ? useSelection.getState().clear() : useSelection.getState().start())}
          >
            <ListChecks size={16} />
          </button>
        </div>
      )}
      {listInView && objects.length > 0 && <div className="list-note">Only items in the map view</div>}

      <div className={`panel-scroll ${selecting ? 'selecting' : ''}`} ref={scroller}>
        {hydrated && objects.length === 0 && (
          <div className="empty-state">
            <FileUp size={32} />
            <p>
              <strong>No saved items yet</strong>
            </p>
            <p>Import GPX, KML or GeoJSON files (or a zip of them), or drop them anywhere on the map.</p>
          </div>
        )}
        {objects.length > 0 && groups.length === 0 && hiddenCount === 0 && (
          <p className="muted pad">{searching ? `No items match “${query}”.` : listInView ? 'Nothing in the map view.' : 'No items.'}</p>
        )}

        <ul className="object-list" style={{ height: total }}>
          {rows.slice(first, last).map((row, k) => {
            const top = offsetOf(first + k);
            if (row.kind === 'item') {
              const o = row.obj;
              return (
                <ObjectRow
                  key={o.id}
                  obj={o}
                  units={units}
                  top={top}
                  filtered={row.filtered}
                  checked={selectedIds.has(o.id)}
                  tagText={o.tags.length ? o.tags.map((t) => tagNames.get(t)).filter(Boolean).join(', ') : ''}
                  reason={row.filtered ? describeReasons(o, filtered.get(o.id), tags, units)[0] : undefined}
                />
              );
            }
            if (row.kind === 'footer')
              return (
                <li key="footer" className="list-footer" style={{ transform: `translateY(${top}px)` }}>
                  <span>
                    {row.hidden.toLocaleString()} {row.hidden === 1 ? 'item' : 'items'} hidden by the filter
                    {searching ? ' match' : ''}
                  </span>
                  <button className="text-button" onClick={() => useListState.setState({ showFiltered: !showFiltered })}>
                    {showFiltered ? 'Leave them out of the list' : 'List them'}
                  </button>
                </li>
              );
            const Icon = OBJECT_MODULES[row.type].icon;
            return (
              <li key={`group-${row.type}`} className="group-row" style={{ transform: `translateY(${top}px)` }}>
                <button
                  className="group-header"
                  onClick={() => useListState.setState({ collapsed: { ...collapsed, [row.type]: !collapsed[row.type] } })}
                  aria-expanded={!collapsed[row.type]}
                >
                  <ChevronDown size={16} className={collapsed[row.type] ? 'rot' : ''} />
                  <Icon size={15} />
                  <span>{TYPE_LABELS[row.type].plural}</span>
                  <span className="count">{row.count.toLocaleString()}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

const ObjectRow = memo(function ObjectRow({
  obj,
  units,
  top,
  filtered,
  checked,
  tagText,
  reason,
}: {
  obj: MapObject;
  units: Units;
  top: number;
  filtered: boolean;
  checked: boolean;
  tagText: string;
  /** Why the filter hides it (for filtered rows). */
  reason?: string;
}) {
  const { select, setVisible } = useObjects.getState();
  const map = useMap();
  const mod = moduleFor(obj);
  const Icon = mod.icon;
  const shown = obj.visible && !filtered;
  const summary = filtered ? reason : [mod.summary?.(obj, units) ?? obj.sourceFile ?? '', tagText].filter(Boolean).join(' · ');

  const open = () => {
    select(obj.id);
    // On phones the sidebar covers the map; get it out of the way to show the object.
    if (isNarrow() && shown) useSettings.getState().set({ sidebarOpen: false });
    if (map && shown) zoomToObjects(map, [obj]);
  };

  const onClick = (e: React.MouseEvent) => {
    const sel = useSelection.getState();
    if (e.shiftKey) sel.extendTo(obj.id, currentOrder);
    else if (e.metaKey || e.ctrlKey || sel.active) sel.toggle(obj.id);
    else open();
  };

  return (
    <li className={`object-row ${shown ? '' : 'hidden-obj'} ${checked ? 'checked' : ''}`} style={{ transform: `translateY(${top}px)` }}>
      <button
        className="row-check"
        role="checkbox"
        aria-checked={checked}
        aria-label={`Select ${obj.name}`}
        onClick={(e) => (e.shiftKey ? useSelection.getState().extendTo(obj.id, currentOrder) : useSelection.getState().toggle(obj.id))}
      >
        {checked && <Check size={13} strokeWidth={3} />}
      </button>
      <button className="object-main" onClick={onClick}>
        <span className="object-icon" style={{ background: obj.color }}>
          <Icon size={14} color="#fff" />
        </span>
        <span className="object-text">
          <span className="object-name">{obj.name}</span>
          {summary && <span className={`object-summary ${filtered ? 'reason' : ''}`}>{summary}</span>}
        </span>
      </button>
      <button
        className="icon-button"
        title={obj.visible ? 'Hide on map' : 'Show on map'}
        aria-label={obj.visible ? `Hide ${obj.name}` : `Show ${obj.name}`}
        onClick={() => setVisible(obj.id, !obj.visible)}
      >
        {obj.visible ? <Eye size={16} /> : <EyeOff size={16} />}
      </button>
    </li>
  );
});
