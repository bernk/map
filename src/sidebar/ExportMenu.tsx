import { Download } from 'lucide-react';
import type { MapObject } from '../model/types';
import { Dropdown } from '../ui/Dropdown';
import { exportObjects } from '../export/exportFiles';

/** Export some objects as GPX or GeoJSON. */
export function ExportMenu({ objects, up, label = true }: { objects: MapObject[]; up?: boolean; label?: boolean }) {
  return (
    <Dropdown label={<><Download size={16} />{label && ' Export'}</>} title="Export" className="tool-button" up={up} align="right" popoverClass="menu">
      {(close) => (
        <>
          <button className="menu-item" onClick={() => (close(), exportObjects(objects, 'gpx'))}>
            GPX <span className="muted">for GPS apps and devices</span>
          </button>
          <button className="menu-item" onClick={() => (close(), exportObjects(objects, 'geojson'))}>
            GeoJSON <span className="muted">for mapping tools</span>
          </button>
        </>
      )}
    </Dropdown>
  );
}
