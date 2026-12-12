import { useEffect, useMemo, useState, type MutableRefObject } from 'react';
import type { ExhibitionScene } from '../../lib/publication.ts';
import type { Viewpoint } from '../../lib/studio.ts';
import { floorName, floorRooms, floorsOf, inRoom } from '../../utils/floors.ts';
import type { WalkPosition } from '../../utils/walking.ts';
import ExhibitionMap from '../Studio/ExhibitionMap.tsx';
import { audioForRoom } from '../../utils/atmosphere.ts';
import Soundscape from './Soundscape.tsx';

export default function WalkGuide({
  setup,
  floor,
  pose,
  onPoint,
  onArt,
  labels,
  setLabels,
  notice,
  clear,
}: {
  setup: ExhibitionScene;
  floor: number;
  pose: MutableRefObject<Viewpoint>;
  onPoint: (p: WalkPosition) => void;
  onArt: (id: string) => void;
  labels: boolean;
  setLabels: (v: boolean) => void;
  notice: string;
  clear: () => void;
}) {
  const exp = setup.experience;
  const [open, setOpen] = useState(() => window.innerWidth > 830);
  const [reading, setReading] = useState(false);
  const [position, setPosition] = useState({ ...pose.current });
  const [visited, setVisited] = useState(new Set<string>());
  const { width, height, stepSize } = setup.dimensions;
  const rooms = useMemo(
    () => floorRooms(width, height, floorsOf(setup)[floor].walls, stepSize),
    [floor, setup, width, height, stepSize],
  );
  useEffect(() => {
    const timer = window.setInterval(() => {
      const p = pose.current;
      setPosition((old) => (old.x === p.x && old.z === p.z && old.yaw === p.yaw ? old : { ...p }));
    }, 90);
    return () => clearInterval(timer);
  }, [pose]);
  const room = rooms.findIndex((r) =>
    inRoom(r, { x: position.x + width / 2, z: position.z + height / 2 }),
  );
  useEffect(() => {
    if (room < 0) return;
    const key = floor + '-' + room;
    setVisited((prev) => (prev.has(key) ? prev : new Set([...prev, key])));
  }, [floor, room]);
  const track = audioForRoom(exp?.roomAudio, floor, rooms[room]);
  const adaptive = !!(exp?.roomAudio?.length || exp?.objects.some((o) => o.audio && !o.hidden));
  const chapter = exp?.chapters.find(
    (c) => c.floor === floor && rooms[room] && inRoom(rooms[room], c),
  );
  return (
    <aside className="walk-guide" aria-label="Visitor guide">
      <div className="guide-actions">
        <button aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? 'Hide map' : 'Map'}
        </button>
        {setup.placements.length > 0 && (
          <button aria-pressed={labels} onClick={() => setLabels(!labels)}>
            Labels
          </button>
        )}
        {exp && (adaptive || exp.sound !== 'quiet') && (
          <Soundscape
            kind={track?.music ?? exp.sound}
            ambience={track?.ambience}
            volume={track?.volume}
            adaptive={adaptive}
            objects={exp.objects.filter((o) => o.floor === floor)}
            listener={{ x: position.x + width / 2, z: position.z + height / 2, yaw: position.yaw }}
          />
        )}
        {exp?.introduction || exp?.signature || exp?.chapters.length ? (
          <button aria-expanded={reading} onClick={() => setReading(!reading)}>
            Guide
          </button>
        ) : null}
      </div>
      {notice && <button onClick={clear}>{notice} ×</button>}
      {chapter && (
        <button className="current-chapter" onClick={() => setReading(!reading)}>
          {chapter.name}
        </button>
      )}
      {reading && exp && (
        <article className="chapter-text">
          {chapter && (
            <>
              <strong>{chapter.name}</strong>
              <p>{chapter.description}</p>
              {chapter.quote && <q>{chapter.quote}</q>}
            </>
          )}
          {exp.introduction && <p>{exp.introduction}</p>}
          <em>{exp.signature}</em>
          {exp.chapters
            .filter((c) => c !== chapter)
            .map((c, i) => (
              <details key={i}>
                <summary>
                  {c.name} · {floorName(c.floor)}
                </summary>
                <p>{c.description}</p>
                {c.quote && <q>{c.quote}</q>}
              </details>
            ))}
        </article>
      )}
      {open && (
        <div className="guide-map">
          <strong>
            {floorName(floor)} · {rooms.filter((_, i) => visited.has(floor + '-' + i)).length}/
            {rooms.length} visited
          </strong>
          <ExhibitionMap
            setup={setup}
            floor={floor}
            pose={position}
            visited={visited}
            onPoint={onPoint}
            onArt={onArt}
            label="Visitor map"
          />
          <small>Tap to walk · Orange dots are artworks</small>
        </div>
      )}
    </aside>
  );
}
