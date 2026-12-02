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
  CREATE INDEX IF NOT EXISTS gallery_owner_updated ON gallery(ownerId, updatedAt DESC);`;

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
      schemaVersion: z
        .union([z.literal(2), z.literal(3), z.literal(4)])
        .default(2)
        .transform(() => 4 as const),
      placements: z
        .array(
          z.object({
            id: z.uuid(),
            artworkId: z.uuid(),
            frame: z
              .object({
                style: z.enum(['none', 'black', 'white', 'wood']),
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
      lighting: z
        .object({
          mood: z.enum(['neutral', 'warm', 'dramatic']),
          brightness: z.number().min(0.2).max(2),
          warmth: z.number().min(0).max(1),
          quality: z.enum(['standard', 'high']),
        })
        .optional(),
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

export async function handleGalleries(
  request: IncomingMessage,
  response: ServerResponse,
  database: DatabaseSync,
  ownerId: string,
  pathname: string,
  origin: string,
) {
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
      .prepare('SELECT setup FROM gallery WHERE ownerId = ? AND id = ?')
      .get(ownerId, id);
    if (!existing) return { status: 404, body: { message: 'Gallery not found.' } };
    const serialized = JSON.stringify(setup);
    // A tab opened before the studio upgrade may silently omit frames, openings and tours.
    const clientVersion = (body as { setup: { schemaVersion?: number } }).setup.schemaVersion ?? 2;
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
    if (saved) return { status: 200, body: saved };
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
