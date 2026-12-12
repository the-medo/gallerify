import { useState } from 'react';
import { LayersIcon, PlusIcon } from '@radix-ui/react-icons';
import { useStore } from '../../store/store.ts';
import { floorName, MAX_FLOORS } from '../../utils/floors.ts';

export default function FloorPicker({ manage = false }: { manage?: boolean }) {
  const active = useStore((s) => s.activeFloor),
    count = useStore((s) => (s.upperFloors?.length ?? 0) + 1);
  const [error, setError] = useState('');
  return (
    <div className="floor-picker">
      <label>
        <LayersIcon aria-hidden="true" />
        <select
          aria-label="Editing floor"
          value={active}
          onChange={(e) => {
            setError('');
            useStore.getState().switchFloor(Number(e.target.value));
          }}
        >
          {Array.from({ length: count }, (_, i) => (
            <option key={i} value={i}>
              {floorName(i)}
            </option>
          ))}
        </select>
      </label>
      {count < MAX_FLOORS && (
        <button
          title="Add a top floor with a connecting staircase"
          type="button"
          onClick={() => {
            try {
              useStore.getState().addFloor();
              setError('');
            } catch (e) {
              setError((e as Error).message);
            }
          }}
        >
          <PlusIcon /> Add floor
        </button>
      )}
      {manage && active === count - 1 && active > 0 && (
        <button
          onClick={() => {
            if (
              window.confirm(
                'Remove ' +
                  floorName(active) +
                  ' with its staircase, chapters and furnishings? Artwork on this floor returns to your library.',
              )
            ) {
              useStore.getState().removeTopFloor();
              setError('');
            }
          }}
        >
          Remove floor
        </button>
      )}
      {error && <span role="alert">{error}</span>}
    </div>
  );
}
