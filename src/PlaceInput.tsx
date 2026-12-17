import { useEffect, useId, useRef, useState } from 'react';
import { merge, popular, quick, searchPlaces, type Place } from './data/places';

interface Props { label: string; end: 'from' | 'to'; value: Place | null; onPick: (p: Place | null) => void; wrong?: boolean }

/** Type, see matching places, choose one. A trip can only use a place that was chosen. */
export function PlaceInput({ label, end, value, onPick, wrong }: Props) {
  const id = useId();
  const [text, setText] = useState(value?.name ?? '');
  const [open, setOpen] = useState(false);
  const [live, setLive] = useState<Place[]>([]);
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');
  const [at, setAt] = useState(0);
  const list = useRef<HTMLUListElement>(null);

  // Follow a place chosen elsewhere, such as by the swap button. While typing, value is null and the text stays.
  useEffect(() => { if (value) setText(value.name); }, [value]);

  const typed = text.trim();
  const fresh = !value && typed.length > 0; // something typed that is not chosen yet
  useEffect(() => {
    setLive([]); setAt(0);
    if (!fresh || typed.length < 3) { setState('idle'); return; }
    const stop = new AbortController();
    setState('busy');
    const wait = setTimeout(() => {
      searchPlaces(typed, stop.signal).then((r) => { setLive(r); setState('idle'); }, () => { if (!stop.signal.aborted) setState('failed'); });
    }, 300);
    return () => { clearTimeout(wait); stop.abort(); };
  }, [typed, fresh]);

  const items = fresh ? merge(quick(typed), live) : popular(end);
  const pick = (p: Place) => { onPick(p); setText(p.name); setOpen(false); };
  const move = (to: number) => { setOpen(true); setAt(to); requestAnimationFrame(() => list.current?.children[to]?.scrollIntoView({ block: 'nearest' })); };

  return (
    <div className="place" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
      <label htmlFor={id}>{label}</label>
      <input id={id} value={text} placeholder="Type a place" autoComplete="off" spellCheck={false} role="combobox" aria-expanded={open} aria-controls={`${id}-list`} aria-autocomplete="list"
        aria-activedescendant={open && items[at] ? `${id}-${at}` : undefined} aria-invalid={wrong || undefined} className={wrong ? 'wrong' : ''}
        onFocus={(e) => { e.target.select(); setAt(0); setOpen(true); }} onClick={() => setOpen(true)}
        onChange={(e) => { setText(e.target.value); onPick(null); setOpen(true); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); move(Math.min(items.length - 1, open ? at + 1 : 0)); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); move(Math.max(0, at - 1)); }
          else if (e.key === 'Enter' && open && items[at]) { e.preventDefault(); pick(items[at]); }
          else if (e.key === 'Escape' && open) { e.preventDefault(); e.stopPropagation(); setOpen(false); }
        }} />
      {open && (
        <div className="drop">
          {!fresh && <p>{end === 'from' ? 'Popular starts' : 'Popular snow places'}</p>}
          <ul ref={list} id={`${id}-list`} role="listbox" aria-label={label}>
            {items.map((p, i) => (
              <li key={`${p.name}${p.lat}${p.lon}`} id={`${id}-${i}`} role="option" aria-selected={i === at} onPointerDown={(e) => e.preventDefault()} onClick={() => pick(p)} onPointerMove={() => setAt(i)}><b>{p.name}</b><span>{p.detail}</span></li>
            ))}
          </ul>
          {state === 'busy' && <p>Looking for more places…</p>}
          {state === 'failed' && <p>Live search is not answering. You can still choose from our list.</p>}
          {state === 'idle' && fresh && !items.length && <p>{typed.length < 3 ? 'Keep typing…' : 'No place found. Check the spelling.'}</p>}
        </div>
      )}
    </div>
  );
}
