import { useEffect, useMemo, useState } from 'react';
import {
  fairWeather,
  defaults,
  soundNames,
  type Atmosphere,
  type RoomAudio,
  type Sound,
} from '../../lib/experience.ts';
import { artworkMediaUrl } from '../../lib/artwork.ts';
import { audioForRoom } from '../../utils/atmosphere.ts';
import { contains, inRoom } from '../../utils/floors.ts';
import { gallerySetupFrom, useStore } from '../../store/store.ts';
import Soundscape from '../Walking/Soundscape.tsx';
import { useFloorRooms } from './useFloorRooms.ts';
import InteriorPreview from './InteriorPreview.tsx';
import ExhibitionMap from './ExhibitionMap.tsx';
import './creative.css';

function Range({
  name,
  value,
  onChange,
  max = 100,
  min = 0,
  step = 1,
  unit = '%',
}: {
  name: string;
  value: number;
  onChange: (n: number) => void;
  max?: number;
  min?: number;
  step?: number;
  unit?: string;
}) {
  return (
    <label className="mix-range">
      {name}
      <input
        aria-label={name}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(+e.target.value)}
      />
      <output>
        {value}
        {unit}
      </output>
    </label>
  );
}
export default function AtmosphereEditor() {
  const s = useStore(),
    floor = s.activeFloor,
    exp = s.experience ?? defaults;
  const setup = useMemo(() => gallerySetupFrom(s), [s]);
  const rooms = useFloorRooms();
  const [index, pick] = useState(0),
    [audio, setAudio] = useState(false),
    [message, notify] = useState('');
  const room = rooms[index] ?? rooms[0];
  const saved = audioForRoom(exp.roomAudio, floor, room);
  const [air, setAir] = useState(exp.atmosphere ?? fairWeather);
  const [track, setTrack] = useState<RoomAudio>({
    ...room.label,
    floor,
    music: 'quiet',
    ambience: 'quiet',
    volume: 0.7,
  });
  useEffect(() => {
    setAir(exp.atmosphere ?? fairWeather);
  }, [exp.atmosphere]);
  useEffect(() => {
    setTrack(saved ?? { ...room.label, floor, music: exp.sound, ambience: 'quiet', volume: 0.7 });
  }, [saved, room, floor, exp.sound]);
  function change(p: Partial<Atmosphere>) {
    setAir({ ...air, ...p });
    notify('');
  }
  function mix(p: Partial<RoomAudio>) {
    setTrack({ ...track, ...p });
    notify('');
  }
  function apply(reset = false) {
    if (audio) {
      const tracks = (exp.roomAudio ?? []).filter((t) => t.floor !== floor || !inRoom(room, t));
      if (!reset) tracks.push({ ...track, ...room.label, floor });
      s.edit('Room audio', {
        experience: { ...exp, roomAudio: tracks.length ? tracks : undefined },
      });
    } else s.edit('Atmosphere', { experience: { ...exp, atmosphere: reset ? undefined : air } });
    notify(reset ? 'Restored defaults.' : audio ? 'Room mix applied.' : 'Atmosphere applied.');
  }
  const photo = air.panorama ? s.artworks[air.panorama] : undefined;
  const preview = useMemo(
    () => (audio ? setup : { ...setup, experience: { ...exp, atmosphere: air } }),
    [setup, audio, air, exp],
  );
  const picker = (name: string, part: 'music' | 'ambience', choices: Sound[]) => (
    <label>
      {name}
      <select value={track[part]} onChange={(e) => mix({ [part]: e.target.value })}>
        {choices.map((k) => (
          <option key={k} value={k}>
            {soundNames[k]}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <section className="studio-section interiors air-editor">
      <div className="studio-controls">
        <button
          aria-pressed={!audio}
          onClick={() => {
            setAudio(false);
            notify('');
          }}
        >
          Weather & sky
        </button>
        <button
          aria-pressed={audio}
          onClick={() => {
            setAudio(true);
            notify('');
          }}
        >
          Room audio
        </button>
      </div>
      <div className="interior-grid">
        <div className="interior-scenes">
          <InteriorPreview
            preview={preview}
            original={setup}
            floor={floor}
            focus={room.label}
            bounds={room.areas.find((r) => contains(r, room.label))}
            initial={audio ? 'Inside' : 'Outdoors'}
            outdoor
          />
          <div className="interior-plan">
            <ExhibitionMap
              label="Atmosphere plan"
              floor={floor}
              setup={setup}
              room={rooms.indexOf(room)}
              onPoint={(p) => {
                pick(
                  Math.max(
                    0,
                    rooms.findIndex((r) => inRoom(r, p)),
                  ),
                );
                notify('');
              }}
            />
            <div>
              <label>
                Listening room
                <select
                  value={rooms.indexOf(room)}
                  onChange={(e) => {
                    pick(+e.target.value);
                    notify('');
                  }}
                >
                  {rooms.map((r, i) => (
                    <option key={i} value={i}>
                      {exp.chapters.find((c) => c.floor === floor && inRoom(r, c))?.name ||
                        'Room ' + (i + 1)}
                    </option>
                  ))}
                </select>
              </label>
              <p>
                {audio
                  ? 'Choose a room to hear its mix.'
                  : 'Check the view through a window or rooflight.'}
              </p>
            </div>
          </div>
        </div>
        <div className="interior-form">
          {audio ? (
            <>
              <h3>Room mix</h3>
              {picker('Music', 'music', [
                'quiet',
                'piano',
                'harp',
                'bells',
                ...(track.music === 'breeze' ? ['breeze' as const] : []),
              ])}
              {picker('Ambience', 'ambience', ['quiet', 'breeze', 'rain', 'sea', 'fire'])}
              <Range
                name="Mix volume"
                value={Math.round(track.volume * 100)}
                onChange={(v) => mix({ volume: v / 100 })}
              />
              <div className="studio-controls">
                <Soundscape
                  preview
                  kind={track.music}
                  ambience={track.ambience}
                  volume={track.volume}
                />
                <small>{saved ? 'Custom room mix' : 'Uses gallery sound'}</small>
              </div>
              <small>
                Visitors choose when to play sound. Music fades between rooms. Set a local sound on
                individual pieces in Decor or Lamps.
              </small>
            </>
          ) : (
            <>
              <div className="studio-controls weather-strip">
                {(['clear', 'rain', 'snow'] as const).map((w, i) => (
                  <button
                    key={w}
                    aria-pressed={air.weather === w}
                    onClick={() => change({ weather: w })}
                  >
                    {['Clear', 'Rain', 'Snow'][i]}
                  </button>
                ))}
              </div>
              {air.weather !== 'clear' && (
                <Range
                  name="Intensity"
                  value={Math.round(air.density * 100)}
                  onChange={(v) => change({ density: v / 100 })}
                />
              )}
              <Range
                name="Fog"
                value={Math.round(air.fog * 100)}
                onChange={(v) => change({ fog: v / 100 })}
              />
              <label className="finish-check">
                <input
                  type="checkbox"
                  checked={air.cycle}
                  onChange={(e) => change({ cycle: e.target.checked })}
                />
                Day and night cycle
              </label>
              {air.cycle ? (
                <>
                  <Range
                    name="Start hour"
                    max={23}
                    value={air.hour}
                    unit=" h"
                    onChange={(hour) => change({ hour })}
                  />
                  <Range
                    name="Full day"
                    min={0.5}
                    step={0.5}
                    max={120}
                    unit=" min"
                    value={air.minutes}
                    onChange={(minutes) => change({ minutes })}
                  />
                </>
              ) : (
                <small>Uses the time of day set in Lighting.</small>
              )}
              <label>
                Outdoor panorama
                <select
                  data-health-focus="true"
                  value={air.panorama ?? ''}
                  onChange={(e) => change({ panorama: e.target.value || undefined })}
                >
                  <option value="">Wooded hills</option>
                  {Object.values(s.artworks).map((a) => (
                    <option value={a.id} key={a.id}>
                      {a.title}
                    </option>
                  ))}
                </select>
              </label>
              {photo && (
                <img
                  className="pan-strip"
                  alt={photo.title}
                  src={artworkMediaUrl(photo, 'thumbnail')}
                />
              )}
              <Range
                name="Direction"
                max={360}
                unit="°"
                value={air.rotation}
                onChange={(rotation) => change({ rotation })}
              />
              <small>
                Upload a 2:1 panoramic image in Art. The chosen image is shared with visitors when
                you publish.
              </small>
            </>
          )}
          <div className="studio-controls finish-actions">
            <button onClick={() => apply()}>{audio ? 'Apply room mix' : 'Apply atmosphere'}</button>
            {(audio ? saved : exp.atmosphere) && (
              <button onClick={() => apply(true)}>
                {audio ? 'Use gallery sound' : 'Reset atmosphere'}
              </button>
            )}
          </div>
          {message && <small role="status">{message}</small>}
        </div>
      </div>
    </section>
  );
}
