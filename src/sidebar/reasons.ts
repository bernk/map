import type { Reason } from '../model/filter';
import { useFilter } from '../model/filter';
import { formatDistance } from '../model/format';
import type { Units } from '../model/settings';
import type { MapObject, Tag } from '../model/types';
import { TYPE_LABELS } from '../model/types';

/** Why an object isn't on the map, in words, e.g. "Tagged “Old”, which is hidden". */
export function describeReasons(obj: MapObject, reasons: Reason[] | undefined, tags: Tag[], units: Units): string[] {
  const f = useFilter.getState();
  const name = (id: string) => tags.find((t) => t.id === id)?.name ?? 'Untagged';
  const out: string[] = [];
  for (const r of reasons ?? []) {
    switch (r.kind) {
      case 'hiddenTag':
        out.push(r.tagId === ':untagged' ? 'Untagged items are hidden' : `Tagged “${name(r.tagId)}”, which is hidden`);
        break;
      case 'notShown': {
        const shown = Object.entries(f.tags).filter(([, s]) => s === 'shown').map(([id]) => `“${name(id)}”`);
        out.push(`Not tagged ${shown.length === 1 ? shown[0] : `with any of ${shown.join(', ')}`}, which ${shown.length === 1 ? 'is' : 'are'} shown`);
        break;
      }
      case 'type':
        out.push(`${TYPE_LABELS[obj.type].plural} are hidden`);
        break;
      case 'before':
        out.push(`Before ${f.from}`);
        break;
      case 'after':
        out.push(`After ${f.to}`);
        break;
      case 'short':
        out.push(`Shorter than ${formatDistance(f.minLength ?? 0, units)}`);
        break;
      case 'long':
        out.push(`Longer than ${formatDistance(f.maxLength ?? 0, units)}`);
        break;
      case 'file':
        out.push(`File name doesn't contain “${f.file}”`);
        break;
    }
  }
  if (!obj.visible) out.push('Hidden individually');
  return out;
}
