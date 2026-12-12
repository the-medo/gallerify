import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { validateBytes } from 'gltf-validator';
import { z } from 'zod';
import { json } from './galleries.ts';
import type { ArtworkStorage } from './artwork-storage.ts';
import { MAX_MODEL_BYTES } from '../src/lib/model-library.ts';

export const modelMigration = `
 CREATE TABLE IF NOT EXISTS galleryModel (
   id TEXT PRIMARY KEY,
   ownerId TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
   name TEXT NOT NULL,
   format TEXT NOT NULL,
   bytes INTEGER NOT NULL,
   createdAt INTEGER NOT NULL
 );
 CREATE INDEX IF NOT EXISTS model_owner ON galleryModel(ownerId,createdAt DESC);`;

// Model ids are immutable. Replacements receive a different key and id.
const key = (owner: string, id: string) => owner + '/' + id + '/' + id + '/model';
const glb = 'model/gltf-binary',
  gltf = 'model/gltf+json';
const localFile = z
  .string()
  .regex(/^data:(?:application\/(?:octet-stream|gltf-buffer)|image\/(?:png|jpeg));base64,/i);
const document = z.object({
  asset: z.object({ version: z.literal('2.0') }),
  buffers: z
    .array(
      z.object({ uri: localFile.optional(), byteLength: z.int().positive().max(MAX_MODEL_BYTES) }),
    )
    .min(1)
    .max(64),
  images: z
    .array(z.object({ uri: localFile.optional(), bufferView: z.int().optional() }))
    .max(32)
    .optional(),
  scene: z.int().nonnegative().optional(),
  scenes: z
    .array(z.object({ nodes: z.array(z.int()).max(1024).optional() }))
    .min(1)
    .max(128),
  nodes: z
    .array(z.object({ mesh: z.int().optional(), children: z.array(z.int()).max(1024).optional() }))
    .min(1)
    .max(1024),
  meshes: z
    .array(
      z.object({
        primitives: z
          .array(
            z.object({
              attributes: z.object({ POSITION: z.int() }),
              indices: z.int().optional(),
              mode: z.literal(4).optional(),
            }),
          )
          .max(128),
      }),
    )
    .min(1)
    .max(512),
  accessors: z.array(z.object({ count: z.int().positive().max(900000) })).max(4096),
  extensionsUsed: z.array(z.string()).optional(),
  extensionsRequired: z.array(z.string()).optional(),
});
export async function inspectModel(bytes: Buffer) {
  const binary = bytes.toString('ascii', 0, 4) === 'glTF';
  const invalid = 'Choose a valid glTF 2.0 or GLB file with a mesh and embedded resources.';
  if (
    binary &&
    (bytes.length < 20 ||
      bytes.readUInt32LE(4) !== 2 ||
      bytes.readUInt32LE(8) !== bytes.length ||
      bytes.toString('ascii', 16, 20) !== 'JSON')
  )
    throw new Error(invalid);
  const raw = binary ? bytes.subarray(20, 20 + bytes.readUInt32LE(12)) : bytes;
  const file = document.parse(JSON.parse(raw.toString('utf8')));
  // Never resolve linked content on the server or in a visitor's browser.
  if (
    file.buffers.some((b, i) => !b.uri && (!binary || i > 0)) ||
    file.images?.some((i) => !i.uri && i.bufferView === undefined)
  )
    throw new Error(invalid);
  const supported = new Set([
    'KHR_materials_unlit',
    'KHR_materials_emissive_strength',
    'KHR_texture_transform',
    'KHR_materials_specular',
    'KHR_materials_ior',
    'KHR_materials_clearcoat',
    'KHR_materials_transmission',
    'KHR_materials_sheen',
    'KHR_materials_volume',
    'KHR_mesh_quantization',
  ]);
  if (
    [...(file.extensionsUsed ?? []), ...(file.extensionsRequired ?? [])].some(
      (x) => !supported.has(x),
    )
  )
    throw new Error(
      'Export a standard uncompressed model without extra lights or unsupported extensions.',
    );
  const pending = [...(file.scenes[file.scene ?? 0]?.nodes ?? [])];
  const visited = new Set<number>();
  let visible = false;
  while (pending.length) {
    const index = pending.pop()!;
    const node = file.nodes[index];
    if (!node || visited.has(index)) throw new Error(invalid);
    visited.add(index);
    if (node.mesh !== undefined) visible = true;
    if (node.children) pending.push(...node.children);
  }
  if (!visible) throw new Error('Export a default scene containing a mesh.');
  let vertices = 0,
    indices = 0,
    primitives = 0;
  for (const node of file.nodes) {
    if (node.mesh === undefined) continue;
    for (const p of file.meshes[node.mesh].primitives) {
      const n = file.accessors[p.attributes.POSITION].count;
      vertices += n;
      indices += p.indices === undefined ? n : file.accessors[p.indices].count;
      primitives++;
    }
  }
  if (
    !vertices ||
    vertices > 600000 ||
    indices > 900000 ||
    primitives > 512 ||
    file.accessors.reduce((n, a) => n + a.count, 0) > 5000000
  )
    throw new Error('Use up to 300,000 triangles, 600,000 vertices and 512 mesh parts.');
  const format = binary ? 'glb' : 'gltf';
  const result = await validateBytes(new Uint8Array(bytes), { maxIssues: 128, format });
  if (result.issues.numErrors || result.issues.truncated) throw new Error(invalid);
  const images = result.info?.resources?.flatMap((r) => (r.image ? [r.image] : [])) ?? [];
  if (
    images.length !== (file.images?.length ?? 0) ||
    images.some((i) => !(i.width <= 4096 && i.height <= 4096)) ||
    images.reduce((n, i) => n + i.width * i.height, 0) > 24000000
  )
    throw new Error('Use embedded PNG or JPEG textures up to 4096 px and 24 megapixels combined.');
  return format;
}
export async function sendModel(
  response: ServerResponse,
  db: DatabaseSync,
  storage: ArtworkStorage,
  owner: string,
  id: string,
) {
  const row = db.prepare('SELECT format FROM galleryModel WHERE id=? AND ownerId=?').get(id, owner);
  if (!row) return json(response, 404, { message: 'Model unavailable.' });
  const bytes = await storage.get(key(owner, id));
  response.writeHead(200, {
    'Content-Type': row.format === 'glb' ? glb : gltf,
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'",
  });
  response.end(bytes);
}
export function checkModel(storage: ArtworkStorage, owner: string, id: string) {
  return storage.check(key(owner, id));
}
export async function handleModels(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  storage: ArtworkStorage,
  owner: string,
  path: string,
  origin: string,
) {
  const id = path.slice('/api/models/'.length);
  const missing = () => json(res, 404, { message: 'Model not found.' });
  if (id && !z.uuid().safeParse(id).success) return missing();
  if (req.method === 'HEAD' && id) {
    if (!db.prepare('SELECT 1 FROM galleryModel WHERE id=? AND ownerId=?').get(id, owner))
      return missing();
    try {
      await checkModel(storage, owner, id);
      res.writeHead(200, { 'Cache-Control': 'private, no-store' });
      res.end();
    } catch {
      json(res, 503, { message: 'Model unavailable.' });
    }
    return;
  }
  if (req.method === 'GET') {
    if (id) return sendModel(res, db, storage, owner, id);
    return json(
      res,
      200,
      db
        .prepare(
          'SELECT id,name,format,bytes FROM galleryModel WHERE ownerId=? ORDER BY createdAt DESC',
        )
        .all(owner),
    );
  }
  if (req.headers.origin !== origin) return json(res, 403, { message: 'Invalid origin.' });
  if (req.method === 'DELETE' && id) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const inUse = db
        .prepare(
          `SELECT 1 FROM gallery g, json_each(g.setup,'$.experience.objects') o WHERE g.ownerId=? AND json_extract(o.value,'$.modelId')=?
    UNION ALL SELECT 1 FROM exhibitionVersion v JOIN gallery g ON g.id=v.galleryId, json_each(v.snapshot,'$.scene.experience.objects') o WHERE g.ownerId=? AND json_extract(o.value,'$.modelId')=? LIMIT 1`,
        )
        .get(owner, id, owner, id);
      if (inUse) {
        db.exec('ROLLBACK');
        return json(res, 409, {
          message:
            'This model is in a saved gallery or live exhibition. Remove the copies and update the exhibition first.',
        });
      }
      const removed = db
        .prepare('DELETE FROM galleryModel WHERE ownerId=? AND id=?')
        .run(owner, id);
      db.exec('COMMIT');
      if (!removed.changes) return missing();
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    await storage.remove(key(owner, id));
    return json(res, 200, { id });
  }
  if (req.method !== 'POST' || id) return json(res, 405, { message: 'Method not allowed.' });
  let name = '';
  try {
    name = decodeURIComponent(String(req.headers['x-model-name'] ?? ''))
      .trim()
      .slice(0, 100);
  } catch {
    name = '';
  }
  if (!name) return json(res, 400, { message: 'Give the model a name.' });
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_MODEL_BYTES) return json(res, 413, { message: 'Use a model up to 20 MB.' });
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks);
  let format: string;
  try {
    format = await inspectModel(bytes);
  } catch (e) {
    const msg =
      e instanceof Error && /^(Choose |Use |Export )/.test(e.message)
        ? e.message
        : 'Check the model and embed all its buffers and textures.';
    return json(res, 400, { message: msg });
  }
  const uid = randomUUID(),
    object = key(owner, uid);
  await storage.put(object, bytes, format === 'glb' ? glb : gltf);
  try {
    const saved = db
      .prepare(
        `INSERT INTO galleryModel(id,ownerId,name,format,bytes,createdAt) SELECT ?,?,?,?,?,?
 WHERE (SELECT COALESCE(SUM(bytes),0) FROM galleryModel WHERE ownerId=?)+? <= ?`,
      )
      .run(uid, owner, name, format, size, Date.now(), owner, size, 500 * 1024 * 1024);
    if (!saved.changes) {
      await storage.remove(object);
      return json(res, 409, { message: 'The 500 MB model library is full.' });
    }
  } catch (e) {
    await storage.remove(object);
    throw e;
  }
  return json(res, 201, { id: uid, name, format, bytes: size });
}
