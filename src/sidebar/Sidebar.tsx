import { PanelLeftClose } from 'lucide-react';
import { useObjects, selectSelected } from '../model/store';
import { useSettings } from '../model/settings';
import { ObjectList } from './ObjectList';
import { ObjectDetail } from './ObjectDetail';
import { SettingsMenu } from './SettingsMenu';

export function Sidebar() {
  const selected = useObjects(selectSelected);
  const set = useSettings((s) => s.set);

  return (
    <aside className="sidebar">
      <header className="app-header">
        <div className="brand">
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width={26} height={26} />
          <span>Waymark</span>
        </div>
        <div className="header-actions">
          <SettingsMenu />
          <button className="icon-button on-dark" title="Hide sidebar" onClick={() => set({ sidebarOpen: false })}>
            <PanelLeftClose size={18} />
          </button>
        </div>
      </header>
      {selected ? <ObjectDetail key={selected.id} obj={selected} /> : <ObjectList />}
    </aside>
  );
}
