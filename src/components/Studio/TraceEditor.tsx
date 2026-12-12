import { useMemo, useState } from 'react';
import { detectWalls, type Scan } from '../../utils/tracePlan.ts';
import { wallIssue } from '../../utils/wallGeometry.ts';
import type { TWall } from '../../utils/types.ts';

type Source = Scan & { url: string };
async function scan(file: File): Promise<Source> {
  if (
    !['image/png', 'image/jpeg', 'image/webp'].includes(file.type) ||
    file.size > 20 * 1024 * 1024
  )
    throw Error('Choose a PNG, JPEG or WebP under 20 MB.');
  const image = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1152 / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    const width = (canvas.width = Math.max(1, Math.round(image.width * scale))),
      height = (canvas.height = Math.max(1, Math.round(image.height * scale)));
    const c = canvas.getContext('2d')!;
    c.fillStyle = 'white';
    c.fillRect(0, 0, width, height);
    c.drawImage(image, 0, 0, width, height);
    const data = c.getImageData(0, 0, width, height).data;
    const ink = new Uint8Array(width * height);
    for (let i = 0; i < ink.length; i++)
      ink[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
    return { ink, width, height, url: canvas.toDataURL('image/jpeg', 0.91) };
  } finally {
    image.close();
  }
}
export default function TraceEditor({
  width,
  height,
  walls,
  importWalls,
  guide,
  cancel,
}: {
  width: number;
  height: number;
  walls: TWall[];
  importWalls: (next: TWall[]) => boolean;
  guide: (url: string) => void;
  cancel: () => void;
}) {
  const [image, setImage] = useState<Source>(),
    [error, notify] = useState('');
  const [cutoff, setCutoff] = useState(125),
    [min, setMin] = useState(1.2),
    [replace, setReplace] = useState(false);
  const [skip, omit] = useState<number[]>([]);
  const lines = useMemo(
    () => (image ? detectWalls(image, width, height, cutoff, min) : []),
    [image, width, height, cutoff, min],
  );
  const next = replace ? [] : walls.slice();
  const allowed = lines.map((line, i) => {
    const w = { id: 'candidate-' + i, textureId: '1', doors: false, line };
    if (wallIssue(w, width, height, [...next, w])) return false;
    if (!skip.includes(i)) next.push(w);
    return true;
  });
  const count = next.length - (replace ? 0 : walls.length);
  return (
    <section className="trace-panel">
      <div className="studio-controls">
        <label>
          Plan image
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              try {
                setImage(await scan(file));
                omit([]);
                notify('');
              } catch (error) {
                notify((error as Error).message);
              }
            }}
          />
        </label>
        <small>
          Crop to the floor edges first. The image scales to {width} × {height} m. Resize the floor
          first to change the scale. Images stay on this device.
        </small>
      </div>
      {error && <p role="alert">{error}</p>}
      {image && (
        <>
          <svg
            className="floor-map"
            aria-label="Detected walls"
            viewBox={`-.3 -.3 ${width + 0.6} ${height + 0.6}`}
          >
            <image
              href={image.url}
              width={width}
              height={height}
              preserveAspectRatio="none"
              opacity={0.54}
            />
            {!replace &&
              walls.map((w) => (
                <line
                  key={w.id}
                  x1={w.line.start.x}
                  x2={w.line.end.x}
                  y1={w.line.start.y}
                  y2={w.line.end.y}
                  stroke="#585044"
                  strokeWidth={0.095}
                />
              ))}
            {lines.map(({ start, end }, i) => {
              const toggle = () =>
                omit(skip.includes(i) ? skip.filter((j) => j !== i) : [...skip, i]);
              return (
                <line
                  key={i}
                  x1={start.x}
                  x2={end.x}
                  y1={start.y}
                  y2={end.y}
                  stroke={!allowed[i] ? '#857e76' : skip.includes(i) ? '#b25735' : '#14816f'}
                  strokeWidth={0.16}
                  strokeDasharray={skip.includes(i) ? '.2 .14' : undefined}
                  role="button"
                  aria-label={'Detected wall ' + (i + 1)}
                  tabIndex={allowed[i] ? 0 : -1}
                  aria-pressed={allowed[i] && !skip.includes(i)}
                  aria-disabled={!allowed[i]}
                  onClick={allowed[i] ? toggle : undefined}
                  onKeyDown={(e) => {
                    if (allowed[i] && ['Enter', ' '].includes(e.key)) {
                      e.preventDefault();
                      toggle();
                    }
                  }}
                />
              );
            })}
          </svg>
          <div className="studio-controls">
            <label>
              Ink threshold
              <input
                type="range"
                min={30}
                max={225}
                value={cutoff}
                onChange={(e) => {
                  setCutoff(+e.target.value);
                  omit([]);
                }}
              />
            </label>
            <label>
              Minimum span · {min} m
              <input
                type="range"
                min={0.4}
                max={6}
                step={0.1}
                value={min}
                onChange={(e) => {
                  setMin(+e.target.value);
                  omit([]);
                }}
              />
            </label>
            <label>
              <input
                type="checkbox"
                checked={replace}
                onChange={(e) => {
                  setReplace(e.target.checked);
                  omit([]);
                }}
              />
              Replace walls on this floor
            </label>
          </div>
          <small>
            Tap a teal line to exclude it. Gray lines overlap existing walls. Review corners and
            doorways after import. Detection works best on straight, dark walls.
          </small>
          <div className="studio-controls">
            <button
              disabled={!count}
              onClick={() => {
                const additions = next
                  .slice(replace ? 0 : walls.length)
                  .map((w) => ({ ...w, id: crypto.randomUUID() }));
                if (importWalls(replace ? additions : [...walls, ...additions])) cancel();
              }}
            >
              {replace ? 'Replace with ' : 'Import '}
              {count} walls
            </button>
            <button onClick={() => guide(image.url)}>Use as tracing guide</button>
          </div>
        </>
      )}
      <button onClick={cancel}>Cancel import</button>
    </section>
  );
}
