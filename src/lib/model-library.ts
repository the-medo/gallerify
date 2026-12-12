export const MAX_MODEL_BYTES = 20 * 1024 * 1024;
export type LibraryModel = { id: string; name: string; format: 'glb' | 'gltf'; bytes: number };
export function modelUrl(id: string, slug?: string) {
  return (
    (slug ? '/api/exhibitions/' + encodeURIComponent(slug) : '/api') +
    '/models/' +
    encodeURIComponent(id)
  );
}

async function readFile(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(new Error('Could not read ' + file.name));
    reader.readAsDataURL(file);
  });
}
// Bundle companion files selected by the owner. Never request a URL from a model.
async function bundle(main: File, files: File[]) {
  if (/\.glb$/i.test(main.name)) return main;
  const data = JSON.parse(await main.text());
  let total = main.size;
  for (const entry of [...(data.buffers ?? []), ...(data.images ?? [])]) {
    if (!entry.uri || entry.uri.startsWith('data:')) continue;
    const name = decodeURIComponent(entry.uri.split('/').pop());
    const matches = files.filter((f) => f.name === name && f !== main);
    if (matches.length !== 1 || /^[a-z]+:|^\/\//i.test(entry.uri))
      throw new Error('Include ' + name + ' alongside the glTF file or export an embedded GLB.');
    total += matches[0].size;
    if (total > MAX_MODEL_BYTES) throw new Error('Bundled model exceeds 20 MB. Try a binary GLB.');
    const mime = /\.png$/i.test(name)
      ? 'image/png'
      : /\.jpe?g$/i.test(name)
      ? 'image/jpeg'
      : 'application/octet-stream';
    entry.uri = 'data:' + mime + ';base64,' + (await readFile(matches[0]));
  }
  return new Blob([JSON.stringify(data)], { type: 'model/gltf+json' });
}
async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'The model library is unavailable.');
  return data;
}
export const libraryModels = {
  list: () => request<LibraryModel[]>('/api/models'),
  remove: (id: string) => request<{ id: string }>(modelUrl(id), { method: 'DELETE' }),
  async import(files: File[]) {
    const roots = files.filter((f) => /\.gl(tf|b)$/i.test(f.name));
    if (roots.length !== 1)
      throw new Error('Choose one .glb or .gltf file along with any companion files.');
    if (files.reduce((n, f) => n + f.size, 0) > MAX_MODEL_BYTES)
      throw new Error('Choose a model up to 20 MB.');
    const main = roots[0];
    const body = await bundle(main, files);
    if (body.size > MAX_MODEL_BYTES)
      throw new Error('Bundled model exceeds 20 MB. Try a binary GLB.');
    return request<LibraryModel>('/api/models', {
      method: 'POST',
      headers: { 'X-Model-Name': encodeURIComponent(main.name.replace(/\.gl(tf|b)$/i, '')) },
      body,
    });
  },
};
