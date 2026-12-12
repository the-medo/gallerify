import { useEffect } from 'react';
import { useStore } from '../../store/store.ts';
export default function History({ shortcuts = false }: { shortcuts?: boolean }) {
  const state = useStore();
  useEffect(() => {
    if (!shortcuts) return;
    const onKey = (e: KeyboardEvent) => {
      if (
        !(e.ctrlKey || e.metaKey) ||
        e.altKey ||
        (e.target instanceof HTMLElement &&
          e.target.closest('input,textarea,select,[contenteditable=true]'))
      )
        return;
      if (
        !['z', 'y'].includes(e.key.toLowerCase()) ||
        document.querySelector('dialog[open]:not(.studio-dialog), .command-dialog[open]')
      )
        return;
      e.preventDefault();
      const store = useStore.getState();
      if (e.shiftKey || e.key.toLowerCase() === 'y') store.redo();
      else store.undo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [shortcuts]);
  return (
    <div className="studio-history">
      {(['Undo', 'Redo'] as const).map((name) => {
        const undo = name === 'Undo';
        const entries = undo ? state.past : state.future;
        return (
          <button
            key={name}
            type="button"
            disabled={!entries.length}
            title={name + ' ' + (entries[entries.length - 1]?.label ?? '')}
            onClick={undo ? state.undo : state.redo}
          >
            {name}
          </button>
        );
      })}
    </div>
  );
}
