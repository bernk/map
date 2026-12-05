import { useEffect, useRef, type ReactNode } from 'react';
import { GeolocateControl, Map as MLMap, NavigationControl, ScaleControl } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import './setupMaplibre';
import { BASEMAPS, basemapLayerId, buildStyle } from './basemaps';
import { useMap, useSetMap } from './MapContext';
import { useSettings } from '../model/settings';
import { LayerPicker } from './LayerPicker';
import { OfflineBadge } from '../ui/OfflineBadge';
import { CoordinateReadout } from './CoordinateReadout';
import { MeasureButton, MeasureTool } from '../tools/MeasureTool';

/**
 * The map surface. `children` are layer components (one per object type) that
 * render nothing themselves and draw into the map via useMap(); they mount once the style is loaded.
 */
export function MapView({ children }: { children?: ReactNode }) {
  const container = useRef<HTMLDivElement>(null);
  const scaleRef = useRef<ScaleControl | null>(null);
  const map = useMap();
  const setMap = useSetMap();
  const { basemapId, hillshade, terrain3d, units } = useSettings();

  // Create the map once.
  useEffect(() => {
    const s = useSettings.getState();
    const m = new MLMap({
      container: container.current!,
      style: buildStyle(s.basemapId, s.hillshade),
      center: s.view.center,
      zoom: s.view.zoom,
      bearing: s.view.bearing,
      pitch: s.view.pitch,
      maxPitch: 80,
      attributionControl: { compact: true },
    });
    m.addControl(new NavigationControl({ visualizePitch: true }), 'top-right');
    m.addControl(
      new GeolocateControl({ positionOptions: { enableHighAccuracy: true }, trackUserLocation: true }),
      'top-right',
    );
    const scale = new ScaleControl({ unit: s.units, maxWidth: 120 });
    m.addControl(scale, 'bottom-left');
    scaleRef.current = scale;

    // The compass only earns its space once the map is rotated or tilted; tapping it resets both.
    const updateCompass = () =>
      m.getContainer().classList.toggle('north-up', Math.abs(m.getBearing()) < 0.5 && m.getPitch() < 0.5);
    updateCompass();
    m.on('rotate', updateCompass);
    m.on('pitch', updateCompass);

    m.on('moveend', () => {
      const c = m.getCenter();
      useSettings.getState().set({
        view: { center: [c.lng, c.lat], zoom: m.getZoom(), bearing: m.getBearing(), pitch: m.getPitch() },
      });
    });
    m.on('load', () => {
      // On small screens start with the attribution collapsed behind its (i) button.
      if (matchMedia('(max-width: 720px)').matches) {
        m.getContainer().querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show');
      }
      setMap(m);
    });
    if (import.meta.env.DEV || import.meta.env.MODE === 'e2e') {
      (window as unknown as { map: MLMap }).map = m;
      import('../testHooks').then(({ hooks }) => (hooks.map = m));
    }

    return () => {
      setMap(null);
      m.remove();
    };
  }, [setMap]);

  // Keep the map in sync with settings.
  useEffect(() => {
    if (!map) return;
    for (const b of BASEMAPS) {
      map.setLayoutProperty(basemapLayerId(b.id), 'visibility', b.id === basemapId ? 'visible' : 'none');
    }
  }, [map, basemapId]);

  useEffect(() => {
    map?.setLayoutProperty('hillshade', 'visibility', hillshade ? 'visible' : 'none');
  }, [map, hillshade]);

  useEffect(() => {
    if (!map) return;
    if (terrain3d) {
      map.setTerrain({ source: 'dem-terrain', exaggeration: 1.2 });
      if (map.getPitch() < 10) map.easeTo({ pitch: 60, duration: 800 });
    } else {
      map.setTerrain(null);
      if (map.getPitch() > 0) map.easeTo({ pitch: 0, duration: 600 });
    }
  }, [map, terrain3d]);

  useEffect(() => {
    scaleRef.current?.setUnit(units);
  }, [units]);

  return (
    <div className="map-wrap">
      <div ref={container} className="map" />
      {map && (
        <>
          <div className="map-tools">
            <LayerPicker />
            <MeasureButton />
          </div>
          <CoordinateReadout map={map} />
          <OfflineBadge />
          {children}
          <MeasureTool />
        </>
      )}
    </div>
  );
}
