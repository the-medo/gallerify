import { hasOpenings } from '../../utils/architecture.ts';
import ObjectEditor from './ObjectEditor.tsx';
import { useState, useMemo } from 'react';
import { defaults, type Experience } from '../../lib/experience.ts';
import { gallerySetupFrom, useStore } from '../../store/store.ts';
import { inRoom } from '../../utils/floors.ts';
import type { WalkPosition } from '../../utils/walking.ts';
import ExhibitionMap from './ExhibitionMap.tsx';
import { useFloorRooms } from './useFloorRooms.ts';

export default function ExperienceEditor({ decor }: { decor: boolean }) {
  const s = useStore(),
    floor = s.activeFloor;
  const exp = s.experience ?? defaults;
  const setup = useMemo(() => gallerySetupFrom(s), [s]);
  const rooms = useFloorRooms();
  const [message, setMessage] = useState('');
  const [index, setRoom] = useState(0);
  const room = rooms[index] ?? rooms[0];
  const belongs = (p: WalkPosition & { floor: number }) => p.floor === floor && inRoom(room, p);
  const chapter = exp.chapters.find(belongs);
  function update(label: string, changes: Partial<Experience>) {
    s.edit(label, { experience: { ...exp, ...changes } });
    setMessage(label + ' · applied');
  }
  return (
    <section className="studio-section curate">
      {decor ? (
        <div className="studio-controls interior-controls">
          <label>
            Ceiling
            <select
              value={exp.ceiling}
              onChange={(e) =>
                update('Ceiling', { ceiling: e.target.value as Experience['ceiling'] })
              }
            >
              <option value="open">
                {hasOpenings(s.architecture) ? 'Open except around roof openings' : 'Open'}
              </option>
              <option value="plaster">Plaster</option>
              <option value="skylight">Skylights</option>
            </select>
          </label>
          <label>
            Doorways
            <select
              value={exp.portals}
              onChange={(e) =>
                update('Doorways', { portals: e.target.value as Experience['portals'] })
              }
            >
              <option value="none">Plain</option>
              <option value="frame">Oak frames</option>
              <option value="arch">Arches</option>
            </select>
          </label>
          <label>
            Soundscape
            <select
              value={exp.sound}
              onChange={(e) =>
                update('Soundscape', { sound: e.target.value as Experience['sound'] })
              }
            >
              <option value="quiet">Silent</option>
              <option value="breeze">Garden breeze</option>
              <option value="piano">Soft keys</option>
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              checked={exp.windows}
              onChange={(e) => update('Landscape panels', { windows: e.target.checked })}
            />
            Landscape panels
          </label>
        </div>
      ) : (
        <form
          className="story-form"
          key={JSON.stringify([
            exp.artist,
            exp.introduction,
            exp.typography,
            exp.signature,
            exp.labels,
          ])}
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            update('Exhibition text', {
              artist: String(data.get('artist')).trim(),
              signature: String(data.get('signature')).trim(),
              introduction: String(data.get('intro')).trim(),
              typography: data.get('font') as Experience['typography'],
              labels: data.has('labels'),
            });
          }}
        >
          <div className="studio-controls">
            <label>
              Artist credit
              <input
                name="artist"
                defaultValue={exp.artist}
                placeholder="On artwork labels"
                maxLength={120}
              />
            </label>
            <label>
              Artist signature
              <input
                name="signature"
                defaultValue={exp.signature}
                placeholder="On the welcome panel"
                maxLength={100}
              />
            </label>
            <label>
              Wall typography
              <select name="font" defaultValue={exp.typography}>
                <option value="serif">Serif</option>
                <option value="sans">Sans serif</option>
                <option value="mono">Monospace</option>
              </select>
            </label>
            <label>
              <input name="labels" type="checkbox" defaultChecked={exp.labels} />
              Show artwork labels
            </label>
          </div>
          <label>
            Entrance introduction
            <textarea
              name="intro"
              rows={3}
              maxLength={600}
              defaultValue={exp.introduction}
              placeholder="Welcome your visitors to the exhibition…"
            />
          </label>
          <button>Apply exhibition text</button>
        </form>
      )}
      {decor ? (
        <ObjectEditor key={floor} />
      ) : (
        <div className="curate-layout">
          <div>
            <ExhibitionMap
              setup={setup}
              floor={floor}
              room={rooms.indexOf(room)}
              label="Select a room"
              onPoint={(point) => {
                setRoom(rooms.findIndex((r) => inRoom(r, point)));
                setMessage('');
              }}
            />
            <small>Select a room on the plan or use the menu.</small>
          </div>
          <form
            key={index + JSON.stringify(chapter)}
            className="story-form"
            onSubmit={(e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              const name = String(data.get('name')).trim();
              if (!name) {
                setMessage('Add a room name.');
                return;
              }
              if (!chapter && exp.chapters.length >= 64) {
                setMessage('This gallery has 64 chapters already.');
                return;
              }
              const next = {
                ...room.label,
                floor,
                name,
                description: String(data.get('description')).trim(),
                quote: String(data.get('quote')).trim(),
              };
              update('Room chapter', {
                chapters: [...exp.chapters.filter((c) => !belongs(c)), next],
              });
            }}
          >
            <h3>Room chapter</h3>
            <label>
              Room
              <select
                value={rooms.indexOf(room)}
                onChange={(e) => {
                  setRoom(Number(e.target.value));
                  setMessage('');
                }}
              >
                {rooms.map((r, i) => (
                  <option key={i} value={i}>
                    {i + 1} ·{' '}
                    {exp.chapters.find((c) => c.floor === floor && inRoom(r, c))?.name ||
                      'Untitled room'}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Room name
              <input name="name" required maxLength={80} defaultValue={chapter?.name} />
            </label>
            <label>
              Description
              <textarea
                name="description"
                rows={3}
                maxLength={450}
                defaultValue={chapter?.description}
              />
            </label>
            <label>
              Quotation
              <textarea name="quote" rows={2} maxLength={180} defaultValue={chapter?.quote} />
            </label>
            <div className="studio-controls">
              <button>Save chapter</button>
              {chapter && (
                <button
                  type="button"
                  onClick={() =>
                    update('Remove chapter', { chapters: exp.chapters.filter((c) => !belongs(c)) })
                  }
                >
                  Remove chapter
                </button>
              )}
            </div>
          </form>
        </div>
      )}
      <small>
        {decor
          ? 'Landscape panels decorate exterior walls. Use Architecture for glazed windows. Visitors can turn sound on in Play.'
          : 'Wall panels and labels use available space. The full text is also available in the visitor guide.'}
      </small>
      <p role="status">{message}</p>
    </section>
  );
}
