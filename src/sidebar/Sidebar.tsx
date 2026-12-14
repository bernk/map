import { PanelLeftClose, Redo2, Undo2 } from 'lucide-react';
import { useHistory, useObjects, selectSelected } from '../model/store';
import { redo, undo } from '../ui/undo';
import { useSettings } from '../model/settings';
import { ObjectList } from './ObjectList';
import { ObjectDetail } from './ObjectDetail';
import { SettingsMenu } from './SettingsMenu';
import { FilterPanel } from './FilterPanel';
import { BatchBar } from './BatchBar';
import { useSidebarView } from './sidebarView';
import { selectingNow, useSelection } from '../model/selection';

export function Sidebar() {
  const selected = useObjects(selectSelected);
  const set = useSettings((s) => s.set);
  const undoLabel = useHistory((s) => s.undo.at(-1)?.label);
  const redoLabel = useHistory((s) => s.redo.at(-1)?.label);
  const mac = /Mac|iPhone|iPad/.test(navigator.platform);
  const view = useSidebarView((s) => s.view);
  const selecting = useSelection(selectingNow);

  return (
    <aside className="sidebar">
      <header className="app-header">
        <div className="brand">
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width={26} height={26} />
          <span>Waymark</span>
        </div>
        <div className="header-actions">
          <button
            className="icon-button on-dark"
            title={undoLabel ? `Undo ${undoLabel} (${mac ? '⌘Z' : 'Ctrl+Z'})` : 'Nothing to undo'}
            aria-label="Undo"
            disabled={!undoLabel}
            onClick={undo}
          >
            <Undo2 size={18} />
          </button>
          <button
            className="icon-button on-dark"
            title={redoLabel ? `Redo ${redoLabel} (${mac ? '⇧⌘Z' : 'Ctrl+Y'})` : 'Nothing to redo'}
            aria-label="Redo"
            disabled={!redoLabel}
            onClick={redo}
          >
            <Redo2 size={18} />
          </button>
          <SettingsMenu />
          <button className="icon-button on-dark" title="Hide sidebar" onClick={() => set({ sidebarOpen: false })}>
            <PanelLeftClose size={18} />
          </button>
        </div>
      </header>
      {selected ? <ObjectDetail key={selected.id} obj={selected} /> : view === 'filter' ? <FilterPanel /> : <ObjectList />}
      {selecting && !selected && view === 'list' && <BatchBar />}
    </aside>
  );
}
