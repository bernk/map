import { memo, useMemo, useRef, useState } from 'react';
import { ChevronDown, Eye, EyeOff, FileUp, Search, X } from 'lucide-react';
import { useObjects } from '../model/store';
import { useSettings, type Units } from '../model/settings';
import { OBJECT_TYPES, TYPE_LABELS, type MapObject, type ObjectType } from '../model/types';
import { moduleFor, OBJECT_MODULES } from '../objects/registry';
import { acceptAttribute } from '../import/importers';
import { useImportFiles } from '../import/useImportFiles';
import { useMap } from '../map/MapContext';
import { zoomToObjects } from '../map/zoom';
import { isNarrow } from '../ui/viewport';
import { useRememberedScroll, useVirtualRows } from './useVirtualRows';

const ROW_H = 54;
const HEADER_H = 38;
const listScroll = { top: 0 };

type Row = { kind: 'header'; type: ObjectType; count: number } | { kind: 'item'; obj: MapObject };

export function ObjectList() {
  const objects = useObjects((s) => s.objects);
  const hydrated = useObjects((s) => s.hydrated);
  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState<Partial<Record<ObjectType, boolean>>>({});
  const fileInput = useRef<HTMLInputElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const importFiles = useImportFiles();
  const units = useSettings((s) => s.units);

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q ? objects.filter((o) => o.name.toLowerCase().includes(q)) : objects;
    return OBJECT_TYPES.map((type) => ({ type, items: filtered.filter((o) => o.type === type) })).filter(
      (g) => g.items.length > 0,
    );
  }, [objects, query]);

  // One flat list of group headers and items, rendered a window at a time.
  const rows = useMemo(() => {
    const out: Row[] = [];
    for (const { type, items } of groups) {
      out.push({ kind: 'header', type, count: items.length });
      if (!collapsed[type]) for (const obj of items) out.push({ kind: 'item', obj });
    }
    return out;
  }, [groups, collapsed]);
  const heights = useMemo(() => rows.map((r) => (r.kind === 'header' ? HEADER_H : ROW_H)), [rows]);
  const { total, first, last, offsetOf } = useVirtualRows(scroller, heights);
  useRememberedScroll(scroller, listScroll);

  return (
    <div className="panel">
      <div className="panel-toolbar">
        <div className="search">
          <Search size={15} />
          <input placeholder="Search saved items" value={query} onChange={(e) => setQuery(e.target.value)} />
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

      <div className="panel-scroll" ref={scroller}>
        {hydrated && objects.length === 0 && (
          <div className="empty-state">
            <FileUp size={32} />
            <p>
              <strong>No saved items yet</strong>
            </p>
            <p>Import tracks, routes, and waypoints, or drop geotagged photos anywhere on the map.</p>
          </div>
        )}
        {objects.length > 0 && groups.length === 0 && <p className="muted pad">No items match “{query}”.</p>}

        <ul className="object-list" style={{ height: total }}>
          {rows.slice(first, last).map((row, k) => {
            const top = offsetOf(first + k);
            if (row.kind === 'item') return <ObjectRow key={row.obj.id} obj={row.obj} units={units} top={top} />;
            const Icon = OBJECT_MODULES[row.type].icon;
            return (
              <li key={`group-${row.type}`} className="group-row" style={{ transform: `translateY(${top}px)` }}>
                <button
                  className="group-header"
                  onClick={() => setCollapsed((c) => ({ ...c, [row.type]: !c[row.type] }))}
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

const ObjectRow = memo(function ObjectRow({ obj, units, top }: { obj: MapObject; units: Units; top: number }) {
  const { select, setVisible } = useObjects.getState();
  const map = useMap();
  const mod = moduleFor(obj);
  const Icon = mod.icon;
  const summary = mod.summary?.(obj, units) ?? obj.sourceFile ?? '';

  return (
    <li className={`object-row ${obj.visible ? '' : 'hidden-obj'}`} style={{ transform: `translateY(${top}px)` }}>
      <button
        className="object-main"
        onClick={() => {
          select(obj.id);
          // On phones the sidebar covers the map; get it out of the way to show the object.
          if (isNarrow() && obj.visible) useSettings.getState().set({ sidebarOpen: false });
          if (map && obj.visible) zoomToObjects(map, [obj]);
        }}
      >
        <span className="object-icon" style={{ background: obj.color }}>
          <Icon size={14} color="#fff" />
        </span>
        <span className="object-text">
          <span className="object-name">{obj.name}</span>
          {summary && <span className="object-summary">{summary}</span>}
        </span>
      </button>
      <button
        className="icon-button"
        title={obj.visible ? 'Hide on map' : 'Show on map'}
        onClick={() => setVisible(obj.id, !obj.visible)}
      >
        {obj.visible ? <Eye size={16} /> : <EyeOff size={16} />}
      </button>
    </li>
  );
});
