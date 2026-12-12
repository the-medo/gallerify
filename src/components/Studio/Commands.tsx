import { useEffect, useRef, useState } from 'react';
import { useStore } from '../../store/store.ts';
import { isTyping } from './shortcuts.ts';

const keys = [
  ['Ctrl / ⌘ K', 'Search commands'],
  ['?', 'Show shortcuts'],
  ['Ctrl / ⌘ Z', 'Undo · add Shift to redo'],
  ['Tab', 'Toggle panels from the focused preview'],
  ['Alt + drag', 'Duplicate artwork or furniture in 3D and artwork in Wall view'],
  ['Shift + R', 'Repeat a decorating action in 3D, Wall view or Arrange'],
  ['Shift + drag', 'Move without snapping in 3D'],
  ['Double-click', 'Approach a piece in 3D'],
  ['Space + drag', 'Pan the 3D preview'],
  ['F · Delete', 'Face or remove selected art in Edit in 3D'],
  ['Shift + click', 'Select multiple walls or pieces in Arrange'],
  ['V · G · R · S', 'Select, move, rotate or scale in Arrange'],
  ['Arrows', 'Adjust selection · hold Shift for larger steps'],
  ['Enter · Esc', 'Apply or cancel the adjustment'],
  ['F · Delete', 'Frame or remove the selection in Arrange'],
  ['Ctrl / ⌘ D · G', 'Duplicate or group in Arrange'],
  ['Ctrl / ⌘ C · V', 'Copy or paste pieces in Layers'],
];

export default function Commands<T extends string>({
  tabs,
  openTool,
  closeStudio,
  start,
}: {
  start: () => void;
  tabs: readonly T[];
  openTool: (tab: T) => void;
  closeStudio: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [query, search] = useState(''),
    [index, highlight] = useState(0),
    [help, guide] = useState(false);
  const state = useStore();
  function open(showHelp: boolean) {
    search('');
    highlight(0);
    guide(showHelp);
    if (!ref.current?.open) ref.current?.showModal();
    if (!showHelp) requestAnimationFrame(() => ref.current?.querySelector('input')?.focus());
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        isTyping(e) ||
        document.querySelector('dialog[open]:not(.studio-dialog), .command-dialog[open]')
      )
        return;
      if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') || e.key === '?') {
        e.preventDefault();
        open(e.key === '?');
      }
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  const actions = [
    ...tabs.map((label) => ({ label, run: () => openTool(label) })),
    ...(['2d', '3d'] as const).map((mode) => ({
      label: mode === '2d' ? 'Floor plan in 2D' : 'Preview in 3D',
      run: () => {
        closeStudio();
        state.setPreviewMode(mode);
      },
    })),
    ...(state.past.length ? [{ label: 'Undo', run: state.undo }] : []),
    ...(state.future.length ? [{ label: 'Redo', run: state.redo }] : []),
    { label: 'Editor guide', run: start },
    { label: 'Keyboard shortcuts', run: () => open(true) },
  ].filter((a) => a.label.toLowerCase().includes(query.trim().toLowerCase()));
  function run(i: number) {
    if (!actions[i]) return;
    ref.current?.close();
    actions[i].run();
  }
  return (
    <>
      <button
        className="studio-open command-key"
        title="Search commands (Ctrl or ⌘ K)"
        aria-label="Search commands"
        onClick={() => open(false)}
      >
        {/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ K' : 'Ctrl K'}
      </button>
      <dialog className="studio-dialog command-dialog" ref={ref} aria-label="Commands">
        <header>
          <h2>{help ? 'Keyboard shortcuts' : 'Commands'}</h2>
          <button onClick={() => open(!help)}>{help ? 'Search commands' : 'Shortcuts'}</button>
          <button onClick={() => ref.current?.close()}>Close</button>
        </header>
        {help ? (
          <dl>
            {keys.map(([k, label]) => (
              <div key={label}>
                <dt>
                  <kbd>{k}</kbd>
                </dt>
                <dd>{label}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <>
            <input
              aria-label="Find a command"
              placeholder="Find a tool or action…"
              value={query}
              onChange={(e) => {
                search(e.target.value);
                highlight(0);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  e.stopPropagation();
                  run(index);
                }
                if (['ArrowDown', 'ArrowUp'].includes(e.key) && actions.length) {
                  e.preventDefault();
                  const next =
                    (index + (e.key === 'ArrowDown' ? 1 : -1) + actions.length) % actions.length;
                  highlight(next);
                  ref.current
                    ?.querySelectorAll('.command-results button')
                    [next]?.scrollIntoView({ block: 'nearest' });
                }
              }}
            />
            <div className="command-results">
              {actions.map(({ label }, i) => (
                <button key={label} aria-pressed={i === index} onClick={() => run(i)}>
                  {label}
                </button>
              ))}
              {!actions.length && <p role="status">No matches. Try a tool name.</p>}
            </div>
          </>
        )}
      </dialog>
    </>
  );
}
