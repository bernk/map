import { PanelLeftOpen } from 'lucide-react';
import { MapProvider } from './map/MapContext';
import { MapView } from './map/MapView';
import { Sidebar } from './sidebar/Sidebar';
import { DropZone } from './import/DropZone';
import { Toasts } from './ui/Toasts';
import { useSettings } from './model/settings';
import { OBJECT_MODULES } from './objects/registry';
import { OBJECT_TYPES } from './model/types';

export default function App() {
  const sidebarOpen = useSettings((s) => s.sidebarOpen);
  const set = useSettings((s) => s.set);

  return (
    <MapProvider>
      <div className={`app ${sidebarOpen ? '' : 'sidebar-closed'}`}>
        {sidebarOpen && <Sidebar />}
        <main className="main">
          {!sidebarOpen && (
            <button className="map-button sidebar-open" title="Show sidebar" onClick={() => set({ sidebarOpen: true })}>
              <PanelLeftOpen size={20} />
            </button>
          )}
          <MapView>
            {OBJECT_TYPES.map((t) => {
              const Layer = OBJECT_MODULES[t].MapLayer;
              return Layer ? <Layer key={t} /> : null;
            })}
          </MapView>
          {/* Bottom panel slot (e.g. track elevation profile) goes here. */}
        </main>
        <DropZone />
        <Toasts />
      </div>
    </MapProvider>
  );
}
