import { useState } from 'react';
import { artworkMediaUrl, type Artwork, type ArtworkPlacement } from '../../lib/artwork.ts';
import { frameColors } from '../../lib/studio.ts';
import type { WallMap } from '../../utils/types.ts';
import {
  faceCoordinates,
  hangingSurface,
  HANGING_TOP,
  outerSize,
} from '../../utils/artworkGeometry.ts';

// Show each continuous wall face straight on so small works and their clearances
// remain legible on a phone. Include existing works in the composition.
export default function SalonPreview({
  placed,
  placements,
  walls,
  artworks,
}: {
  placed: ArtworkPlacement[];
  placements: ArtworkPlacement[];
  walls: WallMap;
  artworks: Record<string, Artwork>;
}) {
  const [index, setIndex] = useState(0);
  const faces: ArtworkPlacement[] = [];
  for (const p of placed) {
    if (!walls[p.wallId]) continue;
    if (
      !faces.some((f) => {
        const c = faceCoordinates(p, walls[f.wallId], f.side, walls);
        if (!c) return false;
        const span = hangingSurface(walls[f.wallId], walls),
          u = c.center * f.side;
        return u >= span.min && u <= span.max;
      })
    )
      faces.push(p);
  }
  const face = faces[index] ?? faces[0];
  if (!face) return null;
  const wall = walls[face.wallId],
    span = hangingSurface(wall, walls);
  const left = face.side === 1 ? span.min : -span.max,
    right = left + span.max - span.min;
  const pieces = placements.flatMap((p) => {
    const c = faceCoordinates(p, wall, face.side, walls);
    return c && c.center >= left && c.center <= right
      ? [{ p, center: c.center, ...outerSize(p) }]
      : [];
  });
  const top = Math.max(
    wall.height ?? HANGING_TOP,
    ...pieces.map(({ p }) => walls[p.wallId].height ?? HANGING_TOP),
  );
  const min = Math.max(left, Math.min(...pieces.map((p) => p.center - p.width / 2)) - 0.35);
  const max = Math.min(right, Math.max(...pieces.map((p) => p.center + p.width / 2)) + 0.35);
  const name = (p: ArtworkPlacement) =>
    'Wall ' + (Object.keys(walls).indexOf(p.wallId) + 1) + (p.side === 1 ? ' · front' : ' · back');
  return (
    <div className="salon-preview">
      {faces.length > 1 ? (
        <label>
          Preview wall{' '}
          <select value={faces.indexOf(face)} onChange={(e) => setIndex(Number(e.target.value))}>
            {faces.map((p, i) => (
              <option key={p.id} value={i}>
                {name(p)}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <strong>{name(face)}</strong>
      )}
      <svg
        viewBox={`${min} 0 ${max - min} ${top}`}
        role="img"
        aria-label="Frontal preview of the salon arrangement"
      >
        <rect x={min} width={max - min} height={top} fill="#dfd5c6" />
        {pieces.map(({ p, center, width, height }) => {
          const art = artworks[p.artworkId],
            f = p.frame;
          return (
            <g key={p.id}>
              <title>{art?.title}</title>
              <rect
                x={center - width / 2}
                y={top - p.elevation - height / 2}
                width={width}
                height={height}
                fill={f ? frameColors[f.style] : '#f4ecdf'}
              />
              {f && (
                <rect
                  x={center - p.width / 2 - f.mount}
                  y={top - p.elevation - p.height / 2 - f.mount}
                  width={p.width + 2 * f.mount}
                  height={p.height + 2 * f.mount}
                  fill="#f3eee3"
                />
              )}
              {art && (
                <image
                  href={artworkMediaUrl(art, 'thumbnail')}
                  x={center - p.width / 2}
                  y={top - p.elevation - p.height / 2}
                  width={p.width}
                  height={p.height}
                />
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
