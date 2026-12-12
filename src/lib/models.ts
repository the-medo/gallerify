import type { ObjectKind } from './experience.ts';

// Plan width, depth and height in metres. Hanging heights are measured down
// from the ceiling. Columns follow the height of the current floor.
type Model = { name: string; size: [number, number, number]; finish: string };
export const models: Record<ObjectKind, Model> = {
  fireplace: { name: 'Fireplace', size: [1.65, 0.58, 1.35], finish: '#c1ac8e' },
  candles: { name: 'Candles', size: [0.46, 0.42, 0.46], finish: '#fff0cd' },
  panel: { name: 'Display panel', size: [1.65, 0.48, 2.1], finish: '#f0eadc' },
  custom: { name: 'Imported model', size: [1, 1, 1], finish: '#d5b188' },
  bench: { name: 'Bench', size: [1.65, 0.53, 0.49], finish: '#aa713e' },
  plant: { name: 'Plant', size: [0.76, 0.76, 1.66], finish: '#b3664b' },
  sculpture: { name: 'Sculpture', size: [0.8, 0.8, 1.89], finish: '#bd7735' },
  pedestal: { name: 'Pedestal', size: [0.62, 0.62, 0.97], finish: '#f0ede4' },
  column: { name: 'Column', size: [0.64, 0.64, Infinity], finish: '#e6dac1' },
  chair: { name: 'Lounge chair', size: [0.88, 0.84, 0.92], finish: '#b56142' },
  sofa: { name: 'Sofa', size: [2.06, 0.87, 0.91], finish: '#447269' },
  ottoman: { name: 'Ottoman', size: [0.74, 0.74, 0.46], finish: '#bc8a45' },
  coffeeTable: { name: 'Coffee table', size: [1.17, 0.64, 0.47], finish: '#754632' },
  bistro: { name: 'Café table', size: [0.8, 0.8, 0.78], finish: '#e5d6b7' },
  vitrine: { name: 'Glass case', size: [1.15, 0.62, 1.45], finish: '#4c504d' },
  easel: { name: 'Easel', size: [0.85, 0.78, 1.8], finish: '#be5a3c' },
  desk: { name: 'Welcome desk', size: [1.92, 0.76, 1.16], finish: '#895637' },
  barrier: { name: 'Velvet rope', size: [1.73, 0.34, 1.02], finish: '#852c3a' },
  bookcase: { name: 'Bookcase', size: [1.26, 0.43, 1.86], finish: '#956039' },
  olive: { name: 'Olive tree', size: [1.14, 1.14, 1.97], finish: '#b5a07e' },
  cactus: { name: 'Cactus', size: [0.86, 0.64, 1.6], finish: '#ba7151' },
  amphora: { name: 'Amphora', size: [0.8, 0.72, 1.33], finish: '#ba6e47' },
  arch: { name: 'Arch study', size: [1.06, 0.53, 1.73], finish: '#547169' },
  stones: { name: 'Balance', size: [0.95, 0.76, 1.53], finish: '#907964' },
  tripod: { name: 'Tripod lamp', size: [0.74, 0.74, 1.72], finish: '#bb894d' },
  arcLamp: { name: 'Arc lamp', size: [1.38, 0.55, 2], finish: '#414648' },
  lantern: { name: 'Garden lantern', size: [0.42, 0.42, 0.71], finish: '#324545' },
  uplight: { name: 'Uplight', size: [0.52, 0.52, 0.45], finish: '#3a4242' },
  pendant: { name: 'Globe pendant', size: [0.4, 0.4, 0.55], finish: '#b48548' },
  ring: { name: 'Halo chandelier', size: [1.16, 1.16, 0.46], finish: '#b78a4c' },
  linear: { name: 'Linear pendant', size: [1.54, 0.18, 0.43], finish: '#414546' },
  track: { name: 'Track spot', size: [0.84, 0.5, 0.5], finish: '#404446' },
};
