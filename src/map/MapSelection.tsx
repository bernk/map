import { useEffect } from 'react';
import type { Map as MLMap } from 'maplibre-gl';
import { useMap } from './MapContext';
import { useObjects } from '../model/store';
import { toolActive } from '../tools/tool';
import { useSelection } from '../model/selection';
import { useSidebarView } from '../sidebar/sidebarView';
import { useSettings } from '../model/settings';

/**
 * Layers that can be clicked to select an object, topmost first. Each feature
 * in them carries the object's id in its `id` property.
 */
export const HIT_LAYERS = ['waypoint-circle', 'route-hit', 'track-hit'];

/** Id of the topmost selectable object at a screen point, if any. */
export function hitObjectId(map: MLMap, point: { x: number; y: number }): string | undefined {
  const pad = 4;
  const layers = HIT_LAYERS.filter((id) => map.getLayer(id));
  const features = map.queryRenderedFeatures(
    [
      [point.x - pad, point.y - pad],
      [point.x + pad, point.y + pad],
    ],
    { layers },
  );
  features.sort((a, b) => HIT_LAYERS.indexOf(a.layer.id) - HIT_LAYERS.indexOf(b.layer.id));
  return features[0]?.properties?.id as string | undefined;
}

/** Ids of the selectable objects drawn inside a screen box. */
function objectsInBox(map: MLMap, a: { x: number; y: number }, b: { x: number; y: number }): string[] {
  const layers = HIT_LAYERS.filter((id) => map.getLayer(id));
  const features = map.queryRenderedFeatures(
    [
      [Math.min(a.x, b.x), Math.min(a.y, b.y)],
      [Math.max(a.x, b.x), Math.max(a.y, b.y)],
    ],
    { layers },
  );
  return [...new Set(features.map((f) => f.properties?.id as string).filter(Boolean))];
}

/** Shows the list with the multi-selection (e.g. after selecting on the map). */
function showSelection() {
  useObjects.getState().select(null);
  useSidebarView.getState().set('list');
  useSettings.getState().set({ sidebarOpen: true });
}

/**
 * One click handler for all object types, so overlapping objects resolve to the topmost one.
 * Clicks on the already-selected object are left to that object's own overlay (e.g. a path's reference point).
 *
 * Multi-selection: Shift-drag selects everything in a box; Shift- or Cmd/Ctrl-click, or any click while
 * selecting, adds or removes one object.
 */
export function MapSelection() {
  const map = useMap()!;
  useBoxSelect(map);
  useEffect(() => {
    const onClick = (e: { point: { x: number; y: number }; originalEvent: MouseEvent }) => {
      if (toolActive()) return;
      const id = hitObjectId(map, e.point);
      const sel = useSelection.getState();
      const ev = e.originalEvent;
      if (id && (sel.active || ev.shiftKey || ev.metaKey || ev.ctrlKey)) {
        sel.toggle(id);
        showSelection();
        return;
      }
      const { selectedId, select } = useObjects.getState();
      if (id && id !== selectedId) select(id);
    };
    const onMove = (e: { point: { x: number; y: number } }) => {
      map.getCanvas().style.cursor = !toolActive() && hitObjectId(map, e.point) ? 'pointer' : '';
    };
    map.on('click', onClick);
    map.on('mousemove', onMove);
    return () => {
      map.off('click', onClick);
      map.off('mousemove', onMove);
    };
  }, [map]);
  return null;
}

/** Shift-drag draws a box; what's inside is added to the multi-selection. Replaces MapLibre's box zoom. */
function useBoxSelect(map: MLMap) {
  useEffect(() => {
    map.boxZoom.disable();
    const canvas = map.getCanvasContainer();
    let start: { x: number; y: number } | null = null;
    let box: HTMLDivElement | null = null;
    const pos = (e: MouseEvent) => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const onMove = (e: MouseEvent) => {
      if (!start) return;
      const p = pos(e);
      if (!box) {
        box = document.createElement('div');
        box.className = 'select-box';
        canvas.append(box);
      }
      box.style.transform = `translate(${Math.min(p.x, start.x)}px, ${Math.min(p.y, start.y)}px)`;
      box.style.width = `${Math.abs(p.x - start.x)}px`;
      box.style.height = `${Math.abs(p.y - start.y)}px`;
    };
    const onUp = (e: MouseEvent) => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      map.dragPan.enable();
      const a = start!;
      start = null;
      box?.remove();
      box = null;
      const b = pos(e);
      // A Shift-click (no drag) adds or removes the object under the pointer.
      const click = Math.abs(a.x - b.x) < 4 && Math.abs(a.y - b.y) < 4;
      if (click) {
        const id = hitObjectId(map, b);
        if (id) {
          useSelection.getState().toggle(id);
          showSelection();
        }
        return;
      }
      const ids = objectsInBox(map, a, b);
      if (ids.length) {
        useSelection.getState().add(ids);
        showSelection();
      }
    };
    const onDown = (e: MouseEvent) => {
      if (!e.shiftKey || e.button !== 0 || toolActive()) return;
      e.preventDefault();
      e.stopPropagation();
      map.dragPan.disable();
      start = pos(e);
      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    };
    canvas.addEventListener('mousedown', onDown, true);
    return () => {
      canvas.removeEventListener('mousedown', onDown, true);
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      box?.remove();
    };
  }, [map]);
}
