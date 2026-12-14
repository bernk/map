import { useCallback } from 'react';
import { useMap } from '../map/MapContext';
import { importFiles } from './importFiles';

/** importFiles, framing the result on this map. */
export function useImportFiles() {
  const map = useMap();
  return useCallback((files: File[]) => importFiles(files, map), [map]);
}
