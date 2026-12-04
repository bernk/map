import { useEffect, useState } from 'react';
import { FileUp } from 'lucide-react';
import { useImportFiles } from './useImportFiles';

/** Full-window drag-and-drop target for importing files. */
export function DropZone() {
  const [dragging, setDragging] = useState(false);
  const importFiles = useImportFiles();

  useEffect(() => {
    let depth = 0;
    const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes('Files');
    const onEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth++;
      setDragging(true);
    };
    const onLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDragging(false);
    };
    const onOver = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault();
    };
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setDragging(false);
      const files = Array.from(e.dataTransfer?.files ?? []);
      if (files.length) importFiles(files);
    };
    window.addEventListener('dragenter', onEnter);
    window.addEventListener('dragleave', onLeave);
    window.addEventListener('dragover', onOver);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onEnter);
      window.removeEventListener('dragleave', onLeave);
      window.removeEventListener('dragover', onOver);
      window.removeEventListener('drop', onDrop);
    };
  }, [importFiles]);

  if (!dragging) return null;
  return (
    <div className="drop-overlay">
      <div className="drop-card">
        <FileUp size={40} />
        <strong>Drop to import</strong>
        <span>Tracks, routes, waypoints, and geotagged photos</span>
      </div>
    </div>
  );
}
