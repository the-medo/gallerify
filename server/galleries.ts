import { floors, trims, rugPatterns } from '../src/lib/interiors.ts';
import { roofStyles } from '../src/utils/architecture.ts';
import {
  soundNames,
  usesNewTools,
  isDisplay,
  holdsModel,
  overhead,
  objectKinds,
  isLamp,
  requiresModelUpgrade,
  MAX_LAMPS,
} from '../src/lib/experience.ts';
import { floorsOf, MAX_FLOORS } from '../src/utils/floors.ts';
import { buildingIssue } from '../src/utils/building.ts';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { defaultGallerySetup, migrateGallerySetup, type GallerySetup } from '../src/lib/gallery.ts';
import { wallKeyFromLine } from '../src/utils/types.ts';
import { wallIssue } from '../src/utils/wallGeometry.ts';
import { placementIssue } from '../src/utils/artworkGeometry.ts';

export const galleryMigration = `
  CREATE TABLE IF NOT EXISTS gallery (
    id TEXT PRIMARY KEY,
    ownerId TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    setup TEXT NOT NULL,
    revision INTEGER NOT NULL DEFAULT 1,
    updatedAt INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS gallery_owner_updated ON gallery(ownerId, updatedAt DESC);
  CREATE TABLE IF NOT EXISTS galleryVersion (
    galleryId TEXT NOT NULL REFERENCES gallery(id) ON DELETE CASCADE,
    revision INTEGER NOT NULL,
    savedAt INTEGER NOT NULL,
    label TEXT,
    setup TEXT NOT NULL,
    PRIMARY KEY (galleryId,revision)
  );`;

const dimensions = z
  .object({
    width: z.int().min(4).max(30),
    height: z.int().min(4).max(30),
    stepSize: z.int().min(2).max(10),
  })
  .refine(({ width, height, stepSize }) =>
    [width, height].every((side) => side >= 2 * stepSize && side % stepSize === 0),
  );
const coordinate = z.number().min(0).max(30);
const point = z.object({ x: coordinate, y: coordinate });
const textureId = z.string().regex(/^[1-8]$/);
const finish = z.union([
  z.object({ color: z.string().regex(/^#[0-9a-f]{6}$/i) }),
  z.object({ textureId }),
]);
const view = z.object({
  x: z.number().min(-200).max(200),
  z: z.number().min(-200).max(200),
  y: z.number().min(-50).max(200),
  yaw: z.number().min(-1000).max(1000),
  pitch: z.number().min(-1.58).max(1.58),
});
const wall = z.object({
  glass: z.boolean().optional(),
  windows: z
    .array(z.object({ start: coordinate, end: coordinate, sill: coordinate, top: coordinate }))
    .max(20)
    .optional(),
  height: z.number().min(1).max(6).optional(),
  thickness: z.number().min(0.1).max(0.6).optional(),
  front: finish.optional(),
  back: finish.optional(),
  openings: z
    .array(z.object({ start: coordinate, end: coordinate }))
    .max(30)
    .optional(),
  id: z.string().max(40),
  line: z.object({ start: point, end: point }),
  doors: z.boolean(),
  textureId,
});
const roomFinishes = z
  .array(z.object({ x: coordinate, z: coordinate, textureId }))
  .max(480)
  .optional();
const upperFloor = z.object({
  walls: z.array(wall).min(1).max(480),
  floorTextureId: textureId,
  roomFinishes,
  stair: z.object({ x: coordinate, z: coordinate, axis: z.enum(['x', 'z']) }),
});
const floorPoint = {
  x: coordinate,
  z: coordinate,
  floor: z
    .int()
    .min(0)
    .max(MAX_FLOORS - 1),
};
const color = z.string().regex(/^#[0-9a-f]{6}$/i);
const lightingSettings = z.object({
  mood: z.enum(['neutral', 'warm', 'dramatic']),
  brightness: z.number().min(0.2).max(2),
  warmth: z.number().min(0).max(1),
  quality: z.enum(['standard', 'high']),
  sun: z
    .object({
      period: z.enum(['day', 'night']),
      direction: z.number().min(0).max(360),
      altitude: z.number().min(5).max(90),
      intensity: z.number().min(0).max(3),
      shadows: z.boolean(),
    })
    .optional(),
  rooms: z
    .array(
      z.object({
        ...floorPoint,
        brightness: z.number().min(0.2).max(2),
        warmth: z.number().min(0).max(1),
      }),
    )
    .max(480)
    .optional(),
});
const lampSettings = z.object({
  on: z.boolean(),
  color,
  power: z.number().min(0).max(20),
  range: z.number().min(1).max(10),
  beam: z.number().min(8).max(65),
  yaw: z.number().min(0).max(360),
  tilt: z.number().min(0).max(80),
  shadows: z.boolean().optional(),
  drop: z.number().min(0).max(5).optional(),
});
const gain = z.number().min(0).max(1);
const sound = z.enum(Object.keys(soundNames) as (keyof typeof soundNames)[]);
const furnishing = z
  .object({
    ...floorPoint,
    kind: z.enum(objectKinds),
    locked: z.boolean().optional(),
    hidden: z.boolean().optional(),
    name: z.string().trim().min(1).max(64).optional(),
    layer: z.string().trim().min(1).max(42).optional(),
    audio: z.object({ kind: sound, range: z.number().min(1).max(18), volume: gain }).optional(),
    id: z.uuid(),
    rotated: z.boolean(),
    flipped: z.boolean().optional(),
    finish: color.optional(),
    angle: z.number().min(0).max(360).optional(),
    groupId: z.uuid().optional(),
    glow: z.number().min(0).max(3).optional(),
    lift: z.number().min(0).max(6).optional(),
    modelId: z.uuid().optional(),
    artworkId: z.uuid().optional(),
    scale: z.number().min(0.2).max(4).optional(),
    lamp: lampSettings.optional(),
  })
  .refine(
    (o) =>
      isLamp(o.kind) === !!o.lamp &&
      (!o.lamp?.drop || overhead(o.kind)) &&
      (!o.artworkId || isDisplay(o.kind)) &&
      (!o.modelId || holdsModel(o.kind)) &&
      !(o.artworkId && o.modelId) &&
      (o.kind !== 'custom' || !!o.modelId) &&
      (!o.lift || (!overhead(o.kind) && o.kind !== 'column')) &&
      (o.scale === undefined || (!isLamp(o.kind) && o.kind !== 'column')),
  );
const options = <T extends Record<string, string>>(values: T) =>
  z.enum(Object.keys(values) as (keyof T & string)[]);
const experience = z.object({
  atmosphere: z
    .object({
      weather: z.enum(['clear', 'rain', 'snow']),
      density: gain,
      fog: gain,
      cycle: z.boolean(),
      hour: z.number().min(0).max(24),
      minutes: z.number().min(0.5).max(120),
      panorama: z.uuid().optional(),
      rotation: z.number().min(0).max(360),
    })
    .optional(),
  roomAudio: z
    .array(z.object({ ...floorPoint, music: sound, ambience: sound, volume: gain }))
    .max(480)
    .optional(),
  interiors: z
    .array(
      z.object({
        ...floorPoint,
        paint: color,
        panel: color,
        accent: color,
        trim: options(trims),
        paving: options(floors),
        rail: z.number().min(0.35).max(1.25),
        keepWalls: z.boolean().optional(),
      }),
    )
    .max(480)
    .optional(),
  rugs: z
    .array(
      z.object({
        ...floorPoint,
        id: z.uuid(),
        width: coordinate,
        depth: coordinate,
        angle: z.number(),
        color,
        thread: color,
        pattern: options(rugPatterns),
      }),
    )
    .max(64)
    .refine((items) => new Set(items.map((o) => o.id)).size === items.length)
    .optional(),
  presets: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(48),
        lighting: lightingSettings,
        lamps: z.array(z.object({ id: z.uuid(), lamp: lampSettings })).max(MAX_LAMPS),
        spots: z
          .array(
            z.object({
              id: z.uuid(),
              intensity: z.number().min(0).max(10),
              beam: z.number().min(0.15).max(1.3),
            }),
          )
          .max(200),
      }),
    )
    .max(12)
    .optional(),
  labels: z.boolean(),
  artist: z.string().max(120),
  introduction: z.string().max(600),
  signature: z.string().max(100),
  typography: z.enum(['serif', 'sans', 'mono']),
  chapters: z
    .array(
      z.object({
        ...floorPoint,
        name: z.string().trim().min(1).max(80),
        description: z.string().max(450),
        quote: z.string().max(180),
      }),
    )
    .max(64),
  objects: z
    .array(furnishing)
    .max(80)
    .refine((items) => items.filter((o) => isLamp(o.kind)).length <= MAX_LAMPS)
    .refine((items) => new Set(items.map((o) => o.id)).size === items.length),
  windows: z.boolean(),
  ceiling: z.enum(['open', 'plaster', 'skylight']),
  portals: z.enum(['none', 'frame', 'arch']),
  sound: z.enum(['quiet', 'breeze', 'piano']),
});
const update = z.object({
  name: z.string().trim().min(1).max(100),
  revision: z.int().positive(),
  setup: z
    .object({
      roomFinishes,
      upperFloors: z
        .array(upperFloor)
        .max(MAX_FLOORS - 1)
        .optional(),
      architecture: z
        .object({
          rooflights: z
            .array(
              z.object({
                ...floorPoint,
                id: z.uuid(),
                width: coordinate,
                depth: coordinate,
                style: options(roofStyles),
                frame: color,
                bays: z.int().min(1).max(12),
              }),
            )
            .max(24)
            .optional(),
          curves: z
            .array(
              z.object({
                id: z.uuid(),
                floor: z.number().int().nonnegative(),
                x: coordinate,
                z: coordinate,
                radius: z.number(),
                start: z.number(),
                sweep: z.number(),
                height: z.number(),
                thickness: z.number(),
                finish: z.enum(['plaster', 'clay', 'slate', 'glass']),
              }),
            )
            .max(32),
          courtyards: z
            .array(
              z.object({
                id: z.uuid(),
                floor: z.number().int().nonnegative(),
                x: coordinate,
                z: coordinate,
                width: coordinate,
                depth: coordinate,
                finish: z.enum(['garden', 'stone']),
              }),
            )
            .max(12),
        })
        .optional(),
      experience: experience.optional(),
      schemaVersion: z
        .union([
          z.literal(2),
          z.literal(3),
          z.literal(4),
          z.literal(5),
          z.literal(6),
          z.literal(7),
          z.literal(8),
          z.literal(9),
          z.literal(10),
          z.literal(11),
          z.literal(12),
        ])
        .default(2)
        .transform(() => 12 as const),
      placements: z
        .array(
          z.object({
            id: z.uuid(),
            artworkId: z.uuid(),
            stackOrder: z.int().min(1).max(200).optional(),
            frame: z
              .object({
                style: z.enum(['none', 'black', 'white', 'wood', 'gold']),
                thickness: z.number().min(0).max(0.1),
                depth: z.number().min(0).max(0.1),
                mount: z.number().min(0).max(0.2),
              })
              .optional(),
            spotlight: z
              .object({ intensity: z.number().min(0).max(10), beam: z.number().min(0.15).max(1.3) })
              .optional(),
            wallId: z.string().max(40),
            side: z.union([z.literal(1), z.literal(-1)]),
            u: z.number().min(-30).max(30),
            elevation: z.number().min(0).max(6),
            width: z.number().min(0.05).max(30),
            height: z.number().min(0.05).max(6),
          }),
        )
        .max(200)
        .default([]),
      dimensions: z.object({
        width: z.number().min(4).max(30),
        height: z.number().min(4).max(30),
        stepSize: z.int().min(2).max(10),
      }),
      lighting: lightingSettings.optional(),
      entrance: z
        .object({ x: z.number().min(-15).max(15), z: z.number().min(-15).max(15) })
        .optional(),
      tour: z
        .array(
          z.object({
            placementId: z.uuid(),
            caption: z.string().max(500),
            seconds: z.number().min(1).max(30),
            view: view.optional(),
            anchor: z.string().max(300).optional(),
          }),
        )
        .max(200)
        .optional(),
      viewpoints: z
        .array(z.object({ id: z.uuid(), name: z.string().trim().min(1).max(80), view }))
        .max(30)
        .optional(),
      cover: z
        .object({
          id: z.uuid(),
          jpeg: z
            .string()
            .max(600000)
            .regex(/^[a-zA-Z0-9+/]+=*$/),
        })
        .optional(),
      generatorSettings: dimensions,
      activePresetId: z.string().max(80).nullable(),
      previewMode: z.enum(['2d', '3d']),
      walls: z.array(wall).min(1).max(480),
      floorTextureId: textureId,
    })
    .refine((scene) => {
      const {
        placements,
        dimensions: { width, height },
      } = scene;
      const plans = floorsOf(scene);
      if (
        scene.lighting?.rooms?.some((p) => p.x >= width || p.z >= height || p.floor >= plans.length)
      )
        return false;
      if (scene.experience?.objects.some((o) => placements.some((p) => p.id === o.id)))
        return false;
      const allWalls = plans.flatMap((f) => f.walls);
      if (
        new Set(placements.map((p) => p.id)).size !== placements.length ||
        new Set(allWalls.map((w) => w.id)).size !== allWalls.length
      )
        return false;
      const supports = new Map<string, Record<string, (typeof allWalls)[number]>>();
      for (const { walls, roomFinishes } of plans) {
        if (roomFinishes?.some((f) => f.x >= width || f.z >= height)) return false;
        const map = Object.fromEntries(walls.map((w) => [w.id, w]));
        for (const w of walls) {
          if (
            !(
              /^wall-[0-9]+;[0-9]+-[0-9]+;[0-9]+$/.test(w.id) || z.uuid().safeParse(w.id).success
            ) ||
            wallIssue(w, width, height, walls)
          )
            return false;
          supports.set(w.id, map);
        }
      }
      return (
        placements.every(
          (p) => supports.has(p.wallId) && !placementIssue(p, supports.get(p.wallId)!),
        ) && !buildingIssue(scene)
      );
    }),
});

export const gallerySetupSchema = update.shape.setup;

export function json(response: ServerResponse, status: number, value: unknown) {
  response.writeHead(status, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify(value));
}

export async function readBody(request: IncomingMessage, response: ServerResponse) {
  if (request.headers['content-type']?.split(';')[0] !== 'application/json') {
    json(response, 415, { message: 'Expected a JSON request.' });
    return;
  }
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes > 1024 * 1024) {
      json(response, 413, { message: 'Gallery setup is too large.' });
      return;
    }
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
  } catch {
    json(response, 400, { message: 'Invalid JSON.' });
  }
}

// Automatic and named versions have separate retention budgets. Both are scoped
// to the owning gallery. Assets stay in the owner's library, never in the log.
function trimVersions(db: DatabaseSync, id: string) {
  for (const [condition, count] of [
    ['IS NULL', 16],
    ['IS NOT NULL', 12],
  ] as const)
    db.prepare(
      'DELETE FROM galleryVersion WHERE galleryId=? AND revision IN (SELECT revision FROM galleryVersion WHERE galleryId=? AND label ' +
        condition +
        ' ORDER BY revision DESC LIMIT -1 OFFSET ?)',
    ).run(id, id, count);
}
async function versions(
  request: IncomingMessage,
  response: ServerResponse,
  db: DatabaseSync,
  owner: string,
  id: string,
  origin: string,
  revision?: string,
) {
  const gallery = db
    .prepare('SELECT revision FROM gallery WHERE id=? AND ownerId=?')
    .get(id, owner);
  const missing = () => json(response, 404, { message: 'Version not found.' });
  if (!gallery) return missing();
  if (request.method === 'GET') {
    if (!revision) {
      const rows = db
        .prepare(
          "SELECT revision,savedAt,label,json_remove(setup,'$.cover','$.experience.presets') AS setup FROM galleryVersion WHERE galleryId=? ORDER BY revision DESC",
        )
        .all(id);
      return json(
        response,
        200,
        rows.map((row) => ({ ...row, setup: migrateGallerySetup(JSON.parse(String(row.setup))) })),
      );
    }
    const row = db
      .prepare('SELECT setup FROM galleryVersion WHERE galleryId=? AND revision=?')
      .get(id, Number(revision));
    if (!row) return missing();
    const setup = migrateGallerySetup(JSON.parse(String(row.setup)));
    const ids = new Set(setup.placements.map((p) => p.artworkId));
    if (setup.experience?.atmosphere?.panorama) ids.add(setup.experience.atmosphere.panorama);
    const models = new Set<string>();
    for (const o of setup.experience?.objects ?? []) {
      if (o.artworkId) ids.add(o.artworkId);
      if (o.modelId) models.add(o.modelId);
    }
    if (
      [...ids].some(
        (ref) => !db.prepare('SELECT 1 FROM artwork WHERE ownerId=? AND id=?').get(owner, ref),
      ) ||
      [...models].some(
        (ref) => !db.prepare('SELECT 1 FROM galleryModel WHERE ownerId=? AND id=?').get(owner, ref),
      )
    )
      return json(response, 409, {
        message:
          'A model or image used in this version has been deleted. This snapshot can only be previewed.',
      });
    return json(response, 200, setup);
  }
  if (request.method !== 'POST' || revision)
    return json(response, 405, { message: 'Method not allowed.' });
  if (request.headers.origin !== origin) return json(response, 403, { message: 'Invalid origin.' });
  const body = await readBody(request, response);
  if (response.writableEnded) return;
  const data = z
    .object({ revision: z.int().positive(), label: z.string().trim().min(1).max(64) })
    .safeParse(body);
  if (!data.success) return json(response, 400, { message: 'Enter a version name.' });
  const result = db
    .prepare(
      'INSERT INTO galleryVersion(galleryId,revision,savedAt,label,setup) SELECT id,revision,updatedAt,?,setup FROM gallery WHERE id=? AND ownerId=? AND revision=? ON CONFLICT(galleryId,revision) DO UPDATE SET label=excluded.label',
    )
    .run(data.data.label, id, owner, data.data.revision);
  if (!result.changes)
    return json(response, 409, {
      message: 'The draft has changed. Save it before naming this version.',
    });
  trimVersions(db, id);
  return json(response, 200, { revision: data.data.revision });
}

export async function handleGalleries(
  request: IncomingMessage,
  response: ServerResponse,
  database: DatabaseSync,
  ownerId: string,
  pathname: string,
  origin: string,
) {
  const history = /^\/api\/galleries\/([a-f0-9-]{36})\/versions(?:\/(\d+))?$/.exec(pathname);
  if (history)
    return versions(request, response, database, ownerId, history[1], origin, history[2]);
  const collection = pathname === '/api/galleries';
  const id = pathname.slice('/api/galleries/'.length);
  const missing = () => json(response, 404, { message: 'Gallery not found.' });
  if (!collection && !z.uuid().safeParse(id).success) return missing();

  if (request.method === 'GET') {
    if (collection) {
      const rows = database
        .prepare(
          'SELECT id, name, updatedAt FROM gallery WHERE ownerId = ? ORDER BY updatedAt DESC, id',
        )
        .all(ownerId);
      return json(response, 200, rows);
    }
    const row = database
      .prepare(
        'SELECT id, name, setup, revision, updatedAt FROM gallery WHERE ownerId = ? AND id = ?',
      )
      .get(ownerId, id);
    if (!row) return missing();
    return json(response, 200, {
      ...row,
      setup: migrateGallerySetup(JSON.parse(String(row.setup))),
    });
  }

  if (request.method !== (collection ? 'POST' : 'PUT')) {
    response.setHeader('Allow', collection ? 'GET, POST' : 'GET, PUT');
    return json(response, 405, { message: 'Method not allowed.' });
  }
  if (request.headers.origin !== origin) return json(response, 403, { message: 'Invalid origin.' });
  const body = await readBody(request, response);
  if (response.writableEnded) return;
  if (collection) {
    // Reusing the same ID after a lost response must reopen the original gallery.
    const parsed = z.object({ id: z.uuid() }).safeParse(body);
    if (!parsed.success) return json(response, 400, { message: 'Invalid gallery ID.' });
    const result = database
      .prepare(
        'INSERT INTO gallery (id, ownerId, name, setup, updatedAt) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING',
      )
      .run(
        parsed.data.id,
        ownerId,
        'Untitled gallery',
        JSON.stringify(defaultGallerySetup()),
        Date.now(),
      );
    if (
      !result.changes &&
      !database
        .prepare('SELECT id FROM gallery WHERE id = ? AND ownerId = ?')
        .get(parsed.data.id, ownerId)
    ) {
      return json(response, 409, { message: 'Gallery ID unavailable.' });
    }
    return json(response, result.changes ? 201 : 200, { id: parsed.data.id });
  }

  const parsed = update.safeParse(body);
  if (!parsed.success) return json(response, 400, { message: 'Check the gallery name and setup.' });
  const { name, setup, revision } = parsed.data;
  // Keep reference checks and the write in one lock, including across processes.
  database.exec('BEGIN IMMEDIATE');
  let result: { status: number; body: unknown };
  try {
    result = save();
    database.exec('COMMIT');
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
  return json(response, result.status, result.body);

  function save(): { status: number; body: unknown } {
    const existing = database
      .prepare('SELECT setup,updatedAt FROM gallery WHERE ownerId = ? AND id = ?')
      .get(ownerId, id);
    if (!existing) return { status: 404, body: { message: 'Gallery not found.' } };
    const serialized = JSON.stringify(setup);
    // A tab opened before the studio upgrade may silently omit frames, openings and tours.
    const clientVersion = (body as { setup: { schemaVersion?: number } }).setup.schemaVersion ?? 2;
    if (
      clientVersion < 12 &&
      (JSON.parse(String(existing.setup)) as GallerySetup).experience?.objects.some((o) => o.name)
    )
      return {
        status: 409,
        body: { message: 'Reload before editing this gallery to keep object names.' },
      };
    if (clientVersion < 11) {
      const exp = (JSON.parse(String(existing.setup)) as GallerySetup).experience;
      if (
        exp?.atmosphere ||
        exp?.roomAudio?.length ||
        exp?.objects.some(
          (o) =>
            o.layer ||
            o.locked ||
            o.hidden ||
            o.audio ||
            o.kind === 'fireplace' ||
            o.kind === 'candles',
        )
      )
        return {
          status: 409,
          body: {
            message: 'Reload before editing this gallery to keep its atmosphere and layers.',
          },
        };
    }
    const panorama = setup.experience?.atmosphere?.panorama;
    if (
      panorama &&
      !database.prepare('SELECT 1 FROM artwork WHERE id=? AND ownerId=?').get(panorama, ownerId)
    )
      return { status: 400, body: { message: 'Choose a panorama from your own library.' } };
    if (clientVersion < 10) {
      const previous = JSON.parse(String(existing.setup)) as GallerySetup;
      if (
        previous.architecture?.rooflights?.length ||
        previous.experience?.rugs?.length ||
        previous.experience?.interiors?.length
      )
        return {
          status: 409,
          body: {
            message: 'This gallery uses new architecture or room finishes. Reload before editing.',
          },
        };
    }
    if (clientVersion < 9) {
      const previous = JSON.parse(String(existing.setup)) as GallerySetup;
      if (previous.experience?.presets?.length || previous.experience?.objects.some(usesNewTools))
        return {
          status: 409,
          body: { message: 'This gallery uses newer design tools. Reload before editing.' },
        };
    }
    if (clientVersion < 8) {
      const previous = JSON.parse(String(existing.setup)) as GallerySetup;
      if (previous.experience?.objects.some(requiresModelUpgrade))
        return {
          status: 409,
          body: { message: 'This gallery uses newer models or lamps. Reload before editing.' },
        };
    }
    if (clientVersion < 7) {
      const previous = JSON.parse(String(existing.setup)) as GallerySetup;
      if (
        previous.architecture ||
        floorsOf(previous).some((f) => f.walls.some((w) => w.glass || w.windows?.length))
      )
        return {
          status: 409,
          body: { message: 'This gallery uses custom architecture. Reload before editing.' },
        };
    }
    if (clientVersion < 6) {
      const previous = JSON.parse(String(existing.setup)) as GallerySetup;
      if (previous.lighting?.sun || previous.lighting?.rooms?.length)
        return {
          status: 409,
          body: { message: 'This exhibition uses newer lighting controls. Reload before editing.' },
        };
    }
    if (clientVersion < 5) {
      const previous = JSON.parse(String(existing.setup)) as GallerySetup;
      if (previous.experience || previous.placements?.some((p) => p.frame?.style === 'gold'))
        return {
          status: 409,
          body: { message: 'This exhibition uses newer features. Reload before editing.' },
        };
    }
    if (clientVersion < 4) {
      const previous = JSON.parse(String(existing.setup)) as GallerySetup;
      if (previous.upperFloors?.length || previous.roomFinishes?.length)
        return {
          status: 409,
          body: {
            message:
              'This gallery uses floor controls from a newer version. Reload before editing.',
          },
        };
    }
    if (clientVersion < 3 && serialized !== existing.setup) {
      const previous = JSON.parse(String(existing.setup)) as GallerySetup;
      const usesStudio =
        previous.lighting ||
        previous.entrance ||
        previous.tour?.length ||
        previous.viewpoints?.length ||
        previous.cover ||
        previous.walls.some(
          (w) =>
            w.height ||
            w.thickness ||
            w.front ||
            w.back ||
            w.openings?.length ||
            w.id !== wallKeyFromLine(w.line),
        ) ||
        previous.placements?.some((p) => p.frame || p.spotlight);
      if (usesStudio)
        return {
          status: 409,
          body: { message: 'This gallery uses newer studio controls. Reload before editing.' },
        };
    }
    for (const o of setup.experience?.objects ?? []) {
      if (
        o.artworkId &&
        !database
          .prepare('SELECT 1 FROM artwork WHERE id=? AND ownerId=?')
          .get(o.artworkId, ownerId)
      )
        return { status: 400, body: { message: 'Choose an artwork from your own library.' } };
      if (
        o.modelId &&
        !database
          .prepare('SELECT 1 FROM galleryModel WHERE id=? AND ownerId=?')
          .get(o.modelId, ownerId)
      )
        return { status: 400, body: { message: 'Choose a model from your own library.' } };
    }
    for (const placement of setup.placements) {
      const artwork = database
        .prepare('SELECT pixelWidth, pixelHeight FROM artwork WHERE id = ? AND ownerId = ?')
        .get(placement.artworkId, ownerId);
      if (
        !artwork ||
        Math.abs(
          placement.width /
            placement.height /
            (Number(artwork.pixelWidth) / Number(artwork.pixelHeight)) -
            1,
        ) > 0.02
      )
        return {
          status: 400,
          body: {
            message:
              'An artwork is unavailable or its proportions changed. Reload your library and try again.',
          },
        };
    }

    const saved = database
      .prepare(
        'UPDATE gallery SET name = ?, setup = ?, revision = revision + 1, updatedAt = ? WHERE ownerId = ? AND id = ? AND revision = ? RETURNING revision, updatedAt',
      )
      .get(name, serialized, Date.now(), ownerId, id, revision);
    if (saved) {
      database
        .prepare(
          'INSERT OR IGNORE INTO galleryVersion(galleryId,revision,savedAt,setup) VALUES(?,?,?,?)',
        )
        .run(id, revision, existing.updatedAt, existing.setup);
      trimVersions(database, id);
      return { status: 200, body: saved };
    }
    const current = database
      .prepare('SELECT name, setup, revision, updatedAt FROM gallery WHERE ownerId = ? AND id = ?')
      .get(ownerId, id);
    if (!current) return { status: 404, body: { message: 'Gallery not found.' } };
    // An interrupted save can be retried after the first write already succeeded.
    if (current.name === name && current.setup === serialized) {
      return { status: 200, body: { revision: current.revision, updatedAt: current.updatedAt } };
    }
    return {
      status: 409,
      body: {
        message: 'This gallery changed in another tab. Reload to open the saved version.',
      },
    };
  }
}
