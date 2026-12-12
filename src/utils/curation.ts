import { artworkDisplaySize, type Artwork, type ArtworkPlacement } from '../lib/artwork.ts';
import { defaults, defaultLamp, isLamp, type Furnishing } from '../lib/experience.ts';
import type { GallerySetup } from '../lib/gallery.ts';
import { daylight, moods } from '../lib/studio.ts';
import { wallKeyFromLine, type TWall } from './types.ts';
import { styles, type ExhibitionStyle } from './generateExhibition.ts';
import { anchorKey, navigation } from './navigation.ts';
import { outerSize, placementIssue, placementsOverlap } from './artworkGeometry.ts';
import { buildingIssue } from './building.ts';

export type Grouping = 'color' | 'theme';
export type Palette = Record<string, number>;
const sectors = ['Ember', 'Ochre', 'Meadow', 'Lagoon', 'Indigo', 'Orchid', 'Monochrome'];
const paint = ['#a24a3d', '#996530', '#4b7158', '#276268', '#344c70', '#704669', '#545451'];
const themes: [RegExp, string][] = [
  [
    /\b(water|waves?|creek|ocean|sea|river|coast|lake|tide|tidal|sails?|pond|marsh|koi|squall|waterway|harbou?r)\b/i,
    'Waterline',
  ],
  [
    /\b(orchard|plants?|birds?|wings?|fern|leaf|leaves|trees?|branches|moth|flowers?|forest|garden|woods?|cockerel|animals?)\b/i,
    'Living forms',
  ],
  [
    /\b(landscape|mountains?|fields?|hills?|quarry|roofs?|horizon|valley|cliffs?|desert|sky|meadow)\b/i,
    'Horizons',
  ],
  [/\b(portraits?|self[- ]?portrait|faces?|figure|hands?|people|potter|dancers?)\b/i, 'Figures'],
  [/\b(abstract|geometric|arcs?|circles?|curves?|dots?|patterns?|geometry)\b/i, 'Rhythm'],
  [/\b(streets?|city|urban|buildings?|train|platform|bridges?|towers?)\b/i, 'City lines'],
  [
    /\b(interior|bottle|letter|curtains?|table|still life|vase|chairs?|stairwell|platform|fruit|orange|window|clementine|napkin)\b/i,
    'Indoors',
  ],
];

// Weight chroma, ignoring transparent pixels and the white paper around a print.
export function colorFamily(pixels: Uint8ClampedArray) {
  const weights = sectors.map(() => 0);
  for (let i = 0; i < pixels.length; i += 4) {
    const r = pixels[i],
      g = pixels[i + 1],
      b = pixels[i + 2],
      a = pixels[i + 3] / 255;
    const max = Math.max(r, g, b),
      c = max - Math.min(r, g, b);
    if (c < 25) {
      weights[6] += a * 9;
      continue;
    }
    const hue = max === r ? (g - b) / c : max === g ? (b - r) / c + 2 : (r - g) / c + 4;
    weights[Math.floor(hue + 0.5 + 6) % 6] += a * c;
  }
  return weights.indexOf(Math.max(...weights));
}

type Member = { art: Artwork; family: number; label: string };
function groupWorks(members: Member[], count: number) {
  const grouped = new Map<string, Member[]>();
  for (const item of members) {
    const group = grouped.get(item.label) ?? [];
    group.push(item);
    grouped.set(item.label, group);
  }
  const lines = Array.from(grouped.values())
    .sort((a, b) => a[0].family - b[0].family)
    .flat();
  // Prefer a boundary between subjects, keeping the rooms similar in size.
  const groups: Member[][] = [];
  for (let n = count; n > 0; n--) {
    const target = lines.length / n;
    let size = Math.round(target);
    for (
      let i = Math.ceil(target * 0.64);
      i <= Math.floor(target * 1.35) && i < lines.length;
      i++
    ) {
      if (
        lines[i].label !== lines[i - 1].label &&
        (lines[size]?.label === lines[size - 1]?.label ||
          Math.abs(target - i) < Math.abs(target - size))
      )
        size = i;
    }
    groups.push(lines.splice(0, n === 1 ? lines.length : size));
  }
  return groups;
}
type Run = {
  wall: TWall;
  side: 1 | -1;
  min: number;
  max: number;
  pieces: ArtworkPlacement[];
  used: number;
};
type Room = {
  x: number;
  z: number;
  index: number;
  members: Member[];
  name: string;
  family: number;
  runs: Run[];
  hung: ArtworkPlacement[];
};

export const roomStyles = ['Classic', 'Lounge', 'Reading room', 'Sculpture hall'] as const;
export type RoomStyle = (typeof roomStyles)[number];
function roomObjects(style: RoomStyle, side: number): [Furnishing['kind'], number, number][] {
  const center = side / 2;
  switch (style) {
    case 'Lounge':
      return [
        ['ring', center, center + 0.56],
        ['sofa', center, center - 0.62],
        ['coffeeTable', center, center + 0.56],
        ['olive', center + 1.9, center - 0.68],
      ];
    case 'Reading room':
      return [
        ['arcLamp', center - 1.11, center - 0.42],
        ['chair', center + 0.2, center - 0.35],
        ['ottoman', center + 0.35, center + 0.7],
        ['bookcase', center + 0.12, center - 1.42],
      ];
    case 'Sculpture hall':
      return [
        ['track', center, center + 0.6],
        ['arch', center, center - 0.45],
        ['stones', center - 1.5, center + 0.45],
        ['amphora', center + 1.5, center + 0.45],
      ];
    case 'Classic':
      return [
        ['bench', center, center + 0.65],
        ['plant', 0.65, 0.65],
        ['plant', side - 0.65, 0.65],
        ['sculpture', center - 1.5, center - 1.2],
      ];
  }
}

export function curateExhibition(
  art: Record<string, Artwork>,
  ids: string[],
  style: ExhibitionStyle,
  by: Grouping,
  palette: Palette = {},
  furnish: RoomStyle | false = 'Classic',
) {
  const theme = styles[style];
  const skipped: { id: string; reason: string }[] = [];
  const selected: Member[] = [];
  for (const id of new Set(ids)) {
    const a = art[id];
    if (!a || selected.length >= 200) {
      skipped.push({
        id,
        reason: a ? 'The gallery holds 200 placements.' : 'Artwork unavailable.',
      });
      continue;
    }
    const match = themes.findIndex(([pattern]) =>
      pattern.test([a.title, a.description, a.medium].join(' ')),
    );
    const family = by === 'color' ? palette[id] ?? 6 : match < 0 ? 6 : [4, 2, 1, 0, 5, 3, 6][match];
    const label =
      by === 'color'
        ? sectors[family]
        : themes[match]?.[1] || a.medium.trim().slice(0, 40) || 'Studies';
    selected.push({ art: a, family, label });
  }
  const n = selected.length;
  const count = n < 5 ? 1 : n <= 14 ? 2 : n <= 21 ? 3 : n <= 30 ? 4 : n <= 48 ? 6 : 9;
  const cols = count === 4 ? 2 : Math.min(count, 3),
    rows = count / cols;
  const side =
    n / count > 8 || selected.some((m) => artworkDisplaySize(m.art).width > 2.3) ? 10 : 8;
  const width = cols * side,
    height = rows * side,
    dims = { width, height, stepSize: 2 };
  const groups = groupWorks(selected, count);
  const titles = new Map<string, number>();
  const rooms: Room[] = groups.map((members, index) => {
    const row = Math.floor(index / cols);
    const x = (row % 2 ? cols - 1 - (index % cols) : index % cols) * side,
      z = row * side;
    const freq = new Map<string, number>();
    for (const m of members) freq.set(m.label, (freq.get(m.label) ?? 0) + 1);
    const primary = [...freq].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'Studies';
    const serial = 1 + (titles.get(primary) ?? 0);
    titles.set(primary, serial);
    return {
      index,
      x,
      z,
      members,
      name: primary + (serial > 1 ? ' ' + serial : ''),
      family: members.find((m) => m.label === primary)?.family ?? 6,
      runs: [],
      hung: [],
    };
  });
  const walls: Record<string, TWall> = {};
  const setup: GallerySetup = {
    schemaVersion: 12,
    activePresetId: null,
    dimensions: dims,
    generatorSettings: dims,
    previewMode: '3d',
    walls: [],
    placements: [],
    floorTextureId: theme.floor,
    entrance: { x: (side - width) / 2, z: side * 0.8 - height / 2 },
    lighting: { ...moods[theme.mood], sun: { ...daylight, altitude: 64 }, rooms: [] },
    experience: {
      ...defaults,
      windows: true,
      ceiling: 'skylight',
      portals: 'arch',
      objects: [],
      chapters: [],
      typography: style === 'salon' ? 'serif' : 'sans',
    },
  };
  for (const room of rooms) {
    const { index, x, z, family } = room;
    const midpoint = { floor: 0, x: x + side / 2, z: z + side / 2 };
    setup.experience!.chapters.push({ ...midpoint, name: room.name, description: '', quote: '' });
    setup.lighting!.rooms!.push({
      ...midpoint,
      brightness: 1,
      warmth: [0.77, 0.7, 0.5, 0.35, 0.3, 0.56, 0.45][family],
    });
    const edge = (a: number, b: number, horizontal: boolean, face: 1 | -1, accent = false) => {
      const line = {
        start: { x: a, y: b },
        end: { x: a + (horizontal ? side : 0), y: b + (horizontal ? 0 : side) },
      };
      const id = wallKeyFromLine(line);
      const wall: TWall = walls[id] ?? {
        line,
        id,
        height: 3.25,
        doors: false,
        textureId: style === 'modern' ? '4' : '1',
      };
      walls[id] = wall;
      const neighbor = rooms.find((r) =>
        horizontal ? r.x === x && r.z === z - face * side : r.z === z && r.x === x + face * side,
      );
      const portal = neighbor && Math.abs(neighbor.index - index) === 1;
      if (portal) wall.openings = [{ start: side / 2 - 1.15, end: side / 2 + 1.15 }];
      if (accent || style !== 'modern')
        wall[face === 1 ? 'front' : 'back'] = { color: accent ? paint[family] : theme.color };
      const add = (min: number, max: number) =>
        room.runs.push({ wall, side: face, min, max, used: 0, pieces: [] });
      if (portal) {
        add(0.52, side / 2 - 1.43);
        add(side / 2 + 1.43, side - 0.52);
      } else add(0.6, side - 0.6);
    };
    edge(x, z, true, 1, true);
    edge(x + side, z, false, 1);
    edge(x, z + side, true, -1);
    edge(x, z, false, -1);
  }
  setup.walls = Object.values(walls);
  const nav = navigation(setup);
  const gap = style === 'salon' ? 0.18 : 0.34;
  for (const room of rooms) {
    const ordered = room.members
      .map((m) => m.art)
      .sort((a, b) => artworkDisplaySize(b).width - artworkDisplaySize(a).width);
    for (const a of ordered) {
      const size = artworkDisplaySize(a);
      const piece: ArtworkPlacement = {
        id: a.id,
        artworkId: a.id,
        ...size,
        wallId: '',
        side: 1,
        elevation: 1.52,
        u: 0,
        frame: theme.frame,
      };
      const outer = outerSize(piece);
      const runs = room.runs
        .filter((r) => outer.width + r.used + (r.pieces.length ? gap : 0) <= r.max - r.min)
        .sort((a, b) => a.used / (a.max - a.min) - b.used / (b.max - b.min));
      const run = runs.find((r) => {
        const proposed = { ...piece, wallId: r.wall.id, side: r.side, u: (r.min + r.max) / 2 };
        return !placementIssue(proposed, walls) && nav.fullView(proposed);
      });
      if (!run) {
        skipped.push({
          id: a.id,
          reason: 'No clear full-frame view at this size in ' + room.name + '.',
        });
        continue;
      }
      run.used += outer.width + (run.pieces.length ? gap : 0);
      run.pieces.push({ ...piece, wallId: run.wall.id, side: run.side });
    }
    for (const run of room.runs) {
      let cursor = (run.min + run.max - run.used) / 2;
      for (const p of run.pieces) {
        const span = outerSize(p).width;
        p.u = cursor + span / 2;
        cursor += span + gap;
        if (
          placementIssue(p, walls) ||
          !nav.fullView(p) ||
          setup.placements.some((q) => placementsOverlap(p, q, walls))
        ) {
          skipped.push({
            id: p.artworkId,
            reason: 'The frame would be obstructed in ' + room.name + '.',
          });
          continue;
        }
        if (!room.hung.length && room.index < 4) p.spotlight = { intensity: 1.75, beam: 0.84 };
        room.hung.push(p);
        setup.placements.push(p);
      }
    }
  }
  for (const room of rooms) {
    const chapter = setup.experience!.chapters[room.index];
    const titles = room.hung.map((p) => art[p.artworkId].title);
    const line =
      by === 'color'
        ? 'Look for the same color in a highlight, a shadow and a background.'
        : 'Look for a shape or subject that returns in the next work.';
    if (titles.length)
      chapter.description =
        titles.length === 1
          ? art[room.hung[0].artworkId].description.slice(0, 400)
          : line +
            '\n\n' +
            titles
              .slice(0, 5)
              .map((t) => t.slice(0, 60))
              .join('  ·  ') +
            (titles.length > 5 ? '  …' : '');
  }
  const objects = setup.experience!.objects;
  if (furnish)
    for (const r of rooms) {
      for (const [kind, x, z] of roomObjects(furnish, side)) {
        const id = '00000000-0000-4000-8000-' + String(1 + objects.length).padStart(12, '0');
        objects.push({
          kind,
          x: r.x + x,
          z: r.z + z,
          id,
          floor: 0,
          rotated: false,
          ...(isLamp(kind) ? { lamp: defaultLamp(kind) } : {}),
        });
        const next = navigation(setup);
        if (
          buildingIssue(setup) ||
          !next.valid ||
          next.disconnected ||
          !setup.placements.every((p) => next.fullView(p))
        )
          objects.pop();
      }
    }
  setup.tour = setup.placements.map((p) => ({
    placementId: p.id,
    seconds: 7,
    caption: art[p.artworkId].description.slice(0, 220),
    anchor: anchorKey(setup, p),
  }));
  const cover = setup.placements[0];
  return {
    setup,
    skipped,
    cover,
    preset: { name: count === 1 ? 'One room' : count + ' connected rooms', width, height },
    groups: rooms.map((r) => ({ name: r.name, count: r.hung.length, color: paint[r.family] })),
  };
}
