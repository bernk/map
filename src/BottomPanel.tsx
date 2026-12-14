import { isShown, useVisibility } from './model/visibility';
import { selectSelected, useObjects } from './model/store';
import { useSettings } from './model/settings';
import { moduleFor } from './objects/registry';

/** Shows the selected object's bottom panel (if its type has one) beneath the map. */
export function BottomPanel() {
  const selected = useObjects(selectSelected);
  const filtered = useVisibility((s) => s.filtered);
  const open = useSettings((s) => s.profileOpen);
  if (!selected || !open || !isShown(selected, filtered)) return null;
  const Panel = moduleFor(selected).BottomPanel;
  return Panel ? <Panel key={selected.id} obj={selected} /> : null;
}
