import { useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { findTag, useObjects } from '../model/store';
import type { MapObject, Tag } from '../model/types';

/**
 * A text field for picking a tag: suggests existing tags as you type, and offers to create a new one.
 * `onPick` gets an existing tag's id, or a name for a new tag.
 */
export function TagInput({
  exclude = [],
  onPick,
  placeholder = 'Add a tag',
  autoFocus,
}: {
  exclude?: readonly string[];
  onPick: (pick: { id: string } | { name: string }) => void;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  const tags = useObjects((s) => s.tags);
  const [text, setText] = useState('');
  const [active, setActive] = useState(0);
  const [focused, setFocused] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const q = text.trim().toLowerCase();
  const options = useMemo(() => {
    const available = tags.filter((t) => !exclude.includes(t.id));
    const matches = q
      ? available
          .filter((t) => t.name.toLowerCase().includes(q))
          .sort((a, b) => Number(!a.name.toLowerCase().startsWith(q)) - Number(!b.name.toLowerCase().startsWith(q)) || a.name.localeCompare(b.name))
      : [...available].sort((a, b) => a.name.localeCompare(b.name));
    const out: ({ tag: Tag } | { create: string })[] = matches.slice(0, 8).map((tag) => ({ tag }));
    if (q && !findTag(text, tags)) out.push({ create: text.trim() });
    return out;
  }, [tags, exclude, q, text]);

  const pick = (o: (typeof options)[number]) => {
    onPick('tag' in o ? { id: o.tag.id } : { name: o.create });
    setText('');
    setActive(0);
    input.current?.focus();
  };

  return (
    <div className="tag-input">
      <input
        ref={input}
        value={text}
        placeholder={placeholder}
        autoFocus={autoFocus}
        aria-label={placeholder}
        onChange={(e) => {
          setText(e.target.value);
          setActive(0);
        }}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') setActive((a) => Math.min(options.length - 1, a + 1));
          else if (e.key === 'ArrowUp') setActive((a) => Math.max(0, a - 1));
          else if (e.key === 'Enter' && options[active]) pick(options[active]);
          else if (e.key === 'Escape') setText('');
          else return;
          e.preventDefault();
        }}
      />
      {focused && options.length > 0 && (
        <ul className="tag-options" role="listbox">
          {options.map((o, i) => (
            <li key={'tag' in o ? o.tag.id : ':create'} role="option" aria-selected={i === active}>
              <button
                className={i === active ? 'active' : ''}
                // Keep focus in the field (a click would blur it first and close the list).
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => pick(o)}
              >
                {'tag' in o ? (
                  <>
                    <span className="tag-dot" style={{ background: o.tag.color }} /> {o.tag.name}
                  </>
                ) : (
                  <>Create tag “{o.create}”</>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function TagChip({ tag, onRemove }: { tag: Tag; onRemove?: () => void }) {
  return (
    <span className="tag-chip">
      <span className="tag-dot" style={{ background: tag.color }} />
      {tag.name}
      {onRemove && (
        <button className="chip-x" onClick={onRemove} aria-label={`Remove tag ${tag.name}`} title="Remove tag">
          <X size={12} />
        </button>
      )}
    </span>
  );
}

/** An object's tags, editable. */
export function TagPicker({ obj }: { obj: MapObject }) {
  const tags = useObjects((s) => s.tags);
  const { editTags } = useObjects.getState();
  const own = obj.tags.map((id) => tags.find((t) => t.id === id)).filter((t): t is Tag => !!t);
  return (
    <div className="tag-picker">
      {own.map((t) => (
        <TagChip key={t.id} tag={t} onRemove={() => editTags([obj.id], { remove: [t.id] })} />
      ))}
      <TagInput
        exclude={obj.tags}
        onPick={(p) => editTags([obj.id], 'id' in p ? { add: [p.id] } : { addNames: [p.name] })}
      />
    </div>
  );
}
