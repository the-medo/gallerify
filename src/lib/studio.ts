export type Frame = {
  style: 'black' | 'white' | 'wood' | 'none';
  thickness: number;
  depth: number;
  mount: number;
};
export const frameColors = { black: '#242321', white: '#eeeae4', wood: '#99683f', none: '#ffffff' };
export type Lighting = {
  mood: 'neutral' | 'warm' | 'dramatic';
  brightness: number;
  warmth: number;
  quality: 'standard' | 'high';
};
export const moods: Record<Lighting['mood'], Lighting> = {
  neutral: { mood: 'neutral', brightness: 1, warmth: 0.24, quality: 'standard' },
  warm: { mood: 'warm', brightness: 1.05, warmth: 0.8, quality: 'standard' },
  dramatic: { mood: 'dramatic', brightness: 0.8, warmth: 0.4, quality: 'standard' },
};
export type Viewpoint = { x: number; z: number; y: number; yaw: number; pitch: number };
export type TourStop = {
  placementId: string;
  caption: string;
  seconds: number;
  view?: Viewpoint;
  anchor?: string;
};
export type StudioSettings = {
  lighting?: Lighting;
  entrance?: { x: number; z: number };
  tour?: TourStop[];
  viewpoints?: { id: string; name: string; view: Viewpoint }[];
  cover?: { id: string; jpeg: string };
};
