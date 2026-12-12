import { useEffect, useRef, useState } from 'react';
import { type Furnishing, type Sound } from '../../lib/experience.ts';
import { spatialMix } from '../../utils/atmosphere.ts';

// One local, seamless mono loop per instrument. Sources share buffers, not position or volume.
function score(ctx: AudioContext, kind: Sound) {
  const rate = 24000;
  const keys =
    kind === 'harp'
      ? [
          220, 330, 415.3, 493.88, 659.26, 554.37, 329.63, 246.94, 196, 293.66, 392, 493.88, 587.33,
          493.88, 369.99, 293.66,
        ]
      : kind === 'bells'
      ? [659, 0, 880, 0, 0, 988, 1318, 0, 0, 0, 740, 0, 988, 0, 0, 0]
      : [
          130.81, 196, 329.63, 392, 293.66, 220, 261.63, 164.81, 146.83, 220, 349.23, 440, 329.63,
          196, 246.94, 293.66,
        ];
  const melodic = ['piano', 'harp', 'bells'].includes(kind);
  const step = kind === 'harp' ? 0.6 : 1.05;
  const buffer = ctx.createBuffer(
    1,
    melodic ? Math.round(rate * step * keys.length) : rate * 12,
    rate,
  );
  const a = buffer.getChannelData(0);
  if (melodic) {
    keys.forEach((f, i) => {
      if (!f) return;
      const start = Math.round(i * step * rate);
      for (let j = 0; j < rate * 4; j++) {
        const t = j / rate,
          p = t * f * 2 * Math.PI;
        const wave =
          Math.sin(p) + 0.21 * Math.sin(p * (kind === 'bells' ? 2.71 : 2)) + 0.11 * Math.sin(p * 3);
        a[(start + j) % a.length] +=
          wave * Math.min(1, t * 120) * Math.exp(-t * (kind === 'harp' ? 3.4 : 2)) * 0.36;
      }
    });
  } else {
    let low = 0,
      pop = 0;
    for (let i = 0; i < a.length; i++) {
      const t = i / rate,
        n = Math.random() * 2 - 1;
      low = 0.94 * low + 0.06 * n;
      pop = Math.random() < 0.00073 ? Math.random() : pop * 0.984;
      const swell = 0.68 + 0.28 * Math.sin((t * Math.PI) / 3);
      const v =
        kind === 'fire'
          ? low * 0.61 + pop * n
          : kind === 'rain'
          ? 0.21 * n + 0.39 * low + pop * 0.34 * n
          : kind === 'sea'
          ? swell * (1.48 * low + 0.084 * n)
          : low * swell;
      a[i] = v * Math.min(1, i / 350, (a.length - i - 1) / 350);
    }
  }
  return buffer;
}
type Channel = { id: string; kind: Sound; gain: number; pan: number };
function mixer() {
  const ctx = new AudioContext();
  void ctx.resume();
  const buffers = new Map<Sound, AudioBuffer>();
  const output = ctx.createGain();
  output.gain.value = 0.36;
  output.connect(ctx.createDynamicsCompressor()).connect(ctx.destination);
  const channels = new Map<
    string,
    { gain: GainNode; pan: StereoPannerNode; source: AudioBufferSourceNode }
  >();
  return {
    close: () => void ctx.close(),
    update(parts: Channel[]) {
      const now = ctx.currentTime;
      const keep = new Set<string>();
      for (const c of parts) {
        if (c.kind === 'quiet' || !c.gain) continue;
        const key = c.id + c.kind;
        keep.add(key);
        if (!channels.has(key)) {
          const gain = ctx.createGain(),
            pan = ctx.createStereoPanner(),
            source = ctx.createBufferSource();
          if (!buffers.has(c.kind)) buffers.set(c.kind, score(ctx, c.kind));
          source.buffer = buffers.get(c.kind)!;
          source.loop = true;
          gain.gain.value = 0;
          source.connect(pan).connect(gain).connect(output);
          source.start(0, (ctx.currentTime + channels.size * 0.71) % source.buffer.duration);
          channels.set(key, { source, gain, pan });
        }
        const node = channels.get(key)!;
        node.gain.gain.setTargetAtTime(c.gain, now, 0.14);
        node.pan.pan.setTargetAtTime(c.pan, now, 0.06);
      }
      for (const [key, c] of channels)
        if (!keep.has(key)) {
          c.gain.gain.setTargetAtTime(0, now, 0.14);
          c.source.stop(now + 0.84);
          c.source.onended = () => {
            c.pan.disconnect();
            c.gain.disconnect();
          };
          channels.delete(key);
        }
    },
  };
}
type Listener = { x: number; z: number; yaw: number };
export default function Soundscape({
  kind,
  ambience = 'quiet',
  volume = 1,
  objects = [],
  listener,
  preview = false,
  adaptive = false,
}: {
  kind: Sound;
  ambience?: Sound;
  volume?: number;
  objects?: Furnishing[];
  listener?: Listener;
  preview?: boolean;
  adaptive?: boolean;
}) {
  const sound = useRef<ReturnType<typeof mixer>>();
  const [playing, setPlaying] = useState(false),
    [failed, setFailed] = useState(false);
  const stop = () => {
    sound.current?.close();
    sound.current = undefined;
  };
  useEffect(() => stop, []);
  useEffect(() => {
    if (!playing) return;
    const parts: Channel[] = [
      { id: 'music', kind, gain: volume, pan: 0 },
      { id: 'ambience', kind: ambience, gain: volume, pan: 0 },
    ];
    if (listener)
      for (const o of objects) {
        if (!o.audio || o.hidden) continue;
        const { gain, pan } = spatialMix(
          o.x - listener.x,
          o.z - listener.z,
          listener.yaw,
          o.audio.range,
        );
        parts.push({ id: o.id, kind: o.audio.kind, gain: gain * o.audio.volume, pan });
      }
    sound.current?.update(parts);
  }, [playing, kind, ambience, volume, listener, objects]);
  return (
    <button
      type="button"
      aria-pressed={playing}
      onClick={() => {
        if (playing) {
          stop();
          setPlaying(false);
          return;
        }
        try {
          sound.current = mixer();
          setPlaying(true);
          setFailed(false);
        } catch {
          stop();
          setFailed(true);
        }
      }}
    >
      {failed
        ? 'Sound unavailable'
        : playing
        ? 'Mute'
        : preview
        ? 'Audition'
        : adaptive
        ? 'Play sound'
        : kind === 'piano'
        ? 'Play soft keys'
        : 'Play breeze'}
    </button>
  );
}
