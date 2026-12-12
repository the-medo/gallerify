import { useMemo, useState } from 'react';
import { gallerySetupFrom, useStore } from '../../store/store.ts';
import { defaults } from '../../lib/experience.ts';
import { schemes } from '../../lib/interiors.ts';
import { inRoom, type FloorRoom } from '../../utils/floors.ts';
import { measureRoom, previewRoom } from '../../utils/roomEditing.ts';
import { useFloorRooms } from './useFloorRooms.ts';
import ExhibitionMap from './ExhibitionMap.tsx';
import InteriorPreview from './InteriorPreview.tsx';

export default function RoomsEditor() {
  const s = useStore(),
    floor = s.activeFloor,
    exp = s.experience ?? defaults;
  const setup = useMemo(() => gallerySetupFrom(s), [s]);
  const rooms = useFloorRooms();
  const [picked, pick] = useState(0),
    [from, source] = useState(1),
    [isolated, isolate] = useState(false);
  const [mode, setMode] = useState(''),
    [message, notify] = useState('');
  const i = rooms[picked] ? picked : 0,
    room = rooms[i];
  const other = rooms[from] && from !== i ? from : rooms.findIndex((_, j) => j !== i);
  const chapterOf = (r: FloorRoom) => exp.chapters.find((c) => c.floor === floor && inRoom(r, c));
  const labels = rooms.map((r, j) => chapterOf(r)?.name || 'Room ' + (j + 1));
  const bounds = useMemo(() => measureRoom(room), [room]);
  const draft = useMemo(
    () =>
      mode && (schemes[mode] || rooms[other])
        ? previewRoom(
            setup,
            floor,
            room,
            schemes[mode]
              ? { style: schemes[mode] }
              : { source: rooms[other], furnish: mode === 'Furnishings' },
          )
        : null,
    [setup, floor, room, mode, other, rooms],
  );
  const scene = draft && typeof draft !== 'string' ? draft.scene : setup;
  function show(next: string) {
    setMode(next);
    notify('');
  }
  function select(index: number) {
    if (index < 0 || index === i) return;
    source(i);
    pick(index);
    show('');
  }
  const chapter = chapterOf(room);
  return (
    <section className="studio-section interiors">
      <div className="studio-controls">
        <select aria-label="Selected room" value={i} onChange={(e) => select(+e.target.value)}>
          {labels.map((n, j) => (
            <option value={j} key={j}>
              {n}
            </option>
          ))}
        </select>
        <strong>
          {bounds.width} × {bounds.depth} m · {bounds.area} m²
        </strong>
        <button aria-pressed={isolated} onClick={() => isolate(!isolated)}>
          {isolated ? 'Show entire floor' : 'Isolate room'}
        </button>
      </div>
      <div className="interior-grid">
        <div className="interior-scenes">
          <ExhibitionMap
            setup={scene}
            floor={floor}
            label="Room plan"
            room={i}
            isolated={isolated ? room : undefined}
            viewBox={
              isolated
                ? [bounds.x - 0.3, bounds.z - 0.3, bounds.width + 0.6, bounds.depth + 0.6].join(' ')
                : undefined
            }
            onPoint={(p) => {
              if (!isolated) select(rooms.findIndex((r) => inRoom(r, p)));
            }}
          />
          <form
            className="studio-controls"
            key={i + ':' + labels[i]}
            onSubmit={(e) => {
              e.preventDefault();
              const name = String(new FormData(e.currentTarget).get('name')).trim();
              if (!name) return notify('Enter a room name.');
              if (!chapter && exp.chapters.length >= 64)
                return notify('The gallery already has 64 chapters.');
              const chapters = chapter
                ? exp.chapters.map((c) => (c === chapter ? { ...c, name } : c))
                : [...exp.chapters, { ...room.label, floor, name, description: '', quote: '' }];
              s.edit('Rename room', { experience: { ...exp, chapters } });
              notify('Updated in Story.');
            }}
          >
            <input
              name="name"
              aria-label="Room name"
              maxLength={80}
              defaultValue={labels[i]}
              required
            />
            <button>Rename room</button>
          </form>
          <InteriorPreview
            original={setup}
            preview={scene}
            floor={floor}
            focus={room.label}
            initial="Above"
            bounds={bounds}
            isolate={isolated ? room : undefined}
          />
        </div>
        <div className="interior-form">
          <h3>Room style</h3>
          <div className="studio-controls">
            {Object.entries(schemes).map(([name, value]) => (
              <button key={name} onClick={() => show(name)} aria-pressed={mode === name}>
                <span className="scheme-dot" style={{ background: value.panel }} />
                {name}
              </button>
            ))}
          </div>
          {other >= 0 ? (
            <>
              <h3>Copy into {labels[i]}</h3>
              <label>
                Copy from
                <select
                  value={other}
                  onChange={(e) => {
                    source(+e.target.value);
                    show('');
                  }}
                >
                  {labels.map(
                    (name, j) =>
                      i !== j && (
                        <option value={j} key={j}>
                          {name}
                        </option>
                      ),
                  )}
                </select>
              </label>
              <div className="studio-controls">
                {['Settings', 'Furnishings'].map((m) => (
                  <button key={m} aria-pressed={mode === m} onClick={() => show(m)}>
                    Preview {m.toLowerCase()}
                  </button>
                ))}
              </div>
              <small>
                Settings replace room finishes, lighting and sound. Furnishings add visible objects,
                lamps and rugs centered in this room.
              </small>
            </>
          ) : (
            <small>Divide the floor into rooms to copy finishes and furnishings.</small>
          )}
          {typeof draft === 'string' ? (
            <p role="alert">{draft}</p>
          ) : (
            draft && (
              <div className="studio-controls">
                <button
                  className="light-apply"
                  onClick={() => {
                    s.edit(
                      mode === 'Furnishings'
                        ? 'Duplicate furnishings'
                        : mode === 'Settings'
                        ? 'Copy room settings'
                        : 'Style room',
                      draft.changes,
                    );
                    show('');
                    notify('Applied to ' + labels[i] + '.');
                  }}
                >
                  Apply {mode}
                </button>
                <button onClick={() => show('')}>Cancel</button>
              </div>
            )
          )}
          {message && <p role="status">{message}</p>}
        </div>
      </div>
    </section>
  );
}
