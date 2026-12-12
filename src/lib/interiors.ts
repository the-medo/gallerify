import type { FloorPoint } from './experience.ts';

export const floors = {
  original: 'Existing floor',
  parquet: 'Oak parquet',
  checker: 'Marble checkerboard',
  terrazzo: 'Terrazzo',
  travertine: 'Travertine',
} as const;
export const trims = {
  none: 'Paint only',
  skirting: 'Base and picture rails',
  panels: 'Raised panels',
  fluted: 'Fluted timber',
} as const;
export type FinishScheme = {
  paint: string;
  panel: string;
  accent: string;
  trim: keyof typeof trims;
  rail: number;
  paving: keyof typeof floors;
  keepWalls?: boolean;
};
export type InteriorFinish = FinishScheme & FloorPoint;

export const schemes: Record<string, FinishScheme> = {
  'Sage salon': {
    paint: '#dbdecc',
    panel: '#526558',
    accent: '#c9ae76',
    trim: 'panels',
    rail: 0.78,
    paving: 'parquet',
  },
  'Clay atelier': {
    paint: '#b45e44',
    panel: '#763d2d',
    accent: '#efd1a0',
    trim: 'skirting',
    rail: 0.8,
    paving: 'travertine',
  },
  Midnight: {
    paint: '#21454c',
    panel: '#142e35',
    accent: '#cda25f',
    trim: 'panels',
    rail: 0.83,
    paving: 'checker',
  },
  'Nordic oak': {
    paint: '#f7f2e8',
    panel: '#ac7149',
    accent: '#473425',
    trim: 'fluted',
    rail: 0.86,
    paving: 'terrazzo',
  },
};
export const floorColors: Record<Exclude<FinishScheme['paving'], 'original'>, string> = {
  parquet: '#b07a4d',
  checker: '#979895',
  terrazzo: '#dbd0c0',
  travertine: '#ddc9aa',
};
export const rugPatterns = {
  medallion: 'Medallion',
  stripe: 'Kilim',
  arches: 'Arches',
  border: 'Double border',
} as const;
export type Rug = FloorPoint & {
  id: string;
  width: number;
  depth: number;
  angle: number;
  color: string;
  thread: string;
  pattern: keyof typeof rugPatterns;
};
