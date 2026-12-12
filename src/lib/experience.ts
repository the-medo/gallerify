import type { InteriorFinish, Rug } from './interiors.ts';
import type { Lighting } from './studio.ts';
export const collections = {
  Essentials: ['bench', 'plant', 'sculpture', 'pedestal', 'column'],
  Fireside: ['fireplace', 'candles'],
  Lounge: ['chair', 'sofa', 'ottoman', 'coffeeTable', 'bistro'],
  Display: ['vitrine', 'easel', 'panel', 'desk', 'barrier', 'bookcase'],
  'Garden & art': ['olive', 'cactus', 'amphora', 'arch', 'stones'],
  'My models': ['custom'],
  Lamps: ['tripod', 'arcLamp', 'lantern', 'uplight', 'pendant', 'ring', 'linear', 'track'],
} as const;
export type Collection = keyof typeof collections;
export const objectKinds = Object.values(collections).flat();
export type ObjectKind = (typeof objectKinds)[number];
export type LampKind = (typeof collections.Lamps)[number];
export const MAX_LAMPS = 12;
export const isLamp = (kind: ObjectKind): kind is LampKind =>
  collections.Lamps.some((k) => k === kind);
export const overhead = (kind: ObjectKind) =>
  kind === 'pendant' || kind === 'track' || kind === 'linear' || kind === 'ring';
export const directional = (kind: ObjectKind) => kind === 'track' || kind === 'uplight';
export type LampSettings = {
  on: boolean;
  color: string;
  power: number;
  range: number;
  beam: number;
  yaw: number;
  tilt: number;
  shadows?: boolean;
  drop?: number;
};
export function defaultLamp(kind: LampKind): LampSettings {
  return {
    on: true,
    color: kind === 'track' ? '#ffefd8' : '#ffd89c',
    power: directional(kind) ? 9 : kind === 'lantern' ? 2 : 5,
    range: directional(kind) ? 7 : 5,
    beam: kind === 'track' ? 22 : 32,
    yaw: 0,
    tilt: kind === 'track' ? 30 : 12,
  };
}
export type FloorPoint = { floor: number; x: number; z: number };
export const soundNames = {
  quiet: 'Silence',
  piano: 'Soft keys',
  harp: 'Harp',
  bells: 'Wind chimes',
  breeze: 'Breeze',
  rain: 'Rainfall',
  sea: 'Waves',
  fire: 'Crackling fire',
} as const;
export type Sound = keyof typeof soundNames;
export type RoomAudio = FloorPoint & { music: Sound; ambience: Sound; volume: number };
export type Atmosphere = {
  weather: 'clear' | 'rain' | 'snow';
  density: number;
  fog: number;
  cycle: boolean;
  hour: number;
  minutes: number;
  panorama?: string;
  rotation: number;
};
export const fairWeather: Atmosphere = {
  weather: 'clear',
  density: 0.65,
  fog: 0,
  cycle: false,
  hour: 12,
  minutes: 3,
  rotation: 0,
};
export type Furnishing = FloorPoint & {
  id: string;
  kind: ObjectKind;
  hidden?: boolean;
  locked?: boolean;
  layer?: string;
  name?: string;
  audio?: { kind: Sound; range: number; volume: number };
  rotated: boolean;
  flipped?: boolean;
  angle?: number;
  lift?: number;
  glow?: number;
  groupId?: string;
  artworkId?: string;
  modelId?: string;
  finish?: string;
  scale?: number;
  lamp?: LampSettings;
};
export const requiresModelUpgrade = (o: Furnishing) =>
  !collections.Essentials.some((k) => k === o.kind) ||
  o.finish !== undefined ||
  o.flipped !== undefined ||
  o.scale !== undefined;
export const isDisplay = (kind: ObjectKind) =>
  kind === 'panel' || kind === 'pedestal' || kind === 'easel' || kind === 'vitrine';
export const holdsModel = (kind: ObjectKind) =>
  kind === 'custom' || kind === 'pedestal' || kind === 'vitrine';
export const usesNewTools = (o: Furnishing) =>
  o.angle !== undefined ||
  o.lift !== undefined ||
  o.glow !== undefined ||
  !!o.groupId ||
  !!o.artworkId ||
  !!o.modelId ||
  o.kind === 'panel' ||
  o.kind === 'custom' ||
  o.lamp?.drop !== undefined ||
  o.lamp?.shadows !== undefined ||
  (o.scale !== undefined && (o.scale < 0.7 || o.scale > 1.25));
export type LightPreset = {
  name: string;
  lighting: Lighting;
  lamps: { id: string; lamp: LampSettings }[];
  spots: { id: string; intensity: number; beam: number }[];
};
export type Chapter = FloorPoint & { name: string; description: string; quote: string };
export type Experience = {
  atmosphere?: Atmosphere;
  roomAudio?: RoomAudio[];
  interiors?: InteriorFinish[];
  rugs?: Rug[];
  presets?: LightPreset[];
  labels: boolean;
  artist: string;
  introduction: string;
  signature: string;
  typography: 'serif' | 'sans' | 'mono';
  chapters: Chapter[];
  objects: Furnishing[];
  windows: boolean;
  ceiling: 'open' | 'plaster' | 'skylight';
  portals: 'none' | 'frame' | 'arch';
  sound: 'quiet' | 'breeze' | 'piano';
};

export const defaults: Experience = {
  labels: true,
  artist: '',
  introduction: '',
  signature: '',
  typography: 'serif',
  chapters: [],
  objects: [],
  windows: false,
  ceiling: 'open',
  portals: 'none',
  sound: 'quiet',
};
