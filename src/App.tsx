import { PanelLeftOpen } from 'lucide-react';
import { MapProvider } from './map/MapContext';
import { MapView } from './map/MapView';
import { Sidebar } from './sidebar/Sidebar';
import { DropZone } from './import/DropZone';
import { Toasts } from './ui/Toasts';
import { useSettings } from './model/settings';
import { LAYER_ORDER, MAP_OVERLAYS, OBJECT_MODULES } from './objects/registry';
import { MapSelection } from './map/MapSelection';
import { BottomPanel } from './BottomPanel';
import { useTool } from './tools/tool';
import { useUndoShortcuts } from './ui/undo';
import { StorageBanner } from './ui/StorageBanner';

export default function App() {
  const sidebarOpen = useSettings((s) => s.sidebarOpen);
  const set = useSettings((s) => s.set);
  const tool = useTool((s) => s.tool);
  useUndoShortcuts();

  return (
    <MapProvider>
      <div className={`app ${sidebarOpen ? '' : 'sidebar-closed'} ${tool ? 'tool-active' : ''}`}>
        {sidebarOpen && <Sidebar />}
        <main className="main">
          {!sidebarOpen && (
            <button className="map-button sidebar-open" title="Show sidebar" onClick={() => set({ sidebarOpen: true })}>
              <PanelLeftOpen size={20} />
            </button>
          )}
          <MapView>
            {LAYER_ORDER.map((t) => {
              const Layer = OBJECT_MODULES[t].MapLayer;
              return Layer ? <Layer key={t} /> : null;
            })}
            {MAP_OVERLAYS.map((Overlay, i) => (
              <Overlay key={i} />
            ))}
            <MapSelection />
          </MapView>
          <BottomPanel />
          {/* Messages sit over the map, below any active tool's banner. */}
          <Toasts />
          <StorageBanner />
        </main>
        <DropZone />
      </div>
    </MapProvider>
  );
}
