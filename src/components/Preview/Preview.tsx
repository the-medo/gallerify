import { canWalkAt, createWalkSpace, getWalkEntrance } from '../../utils/walking.ts';
import { bounds, stairRect } from '../../utils/floors.ts';
import FloorPicker from '../Studio/FloorPicker.tsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import { gallerySetupFrom, useStore } from '../../store/store.ts';
import Preview2d from './Preview2d.tsx';
import Preview3d from './Preview3d.tsx';
import TextureSelector from '../TextureSelector/TextureSelector.tsx';
import { galleryPresets } from '../../presets/galleryPresets.ts';
import FloorTextureSelector from '../TextureSelector/FloorTextureSelector.tsx';
import { PlayIcon } from '@radix-ui/react-icons';
import GalleryWalk from '../Walking/GalleryWalk.tsx';

function EditorWalk({ name, onExit }: { name: string; onExit: () => void }) {
  const [setup] = useState(() => gallerySetupFrom(useStore.getState()));
  const artworks = useStore((state) => state.artworks);
  return <GalleryWalk name={name} setup={setup} artworks={artworks} onExit={onExit} />;
}

export default function Preview({
  showMaterials = true,
  galleryName,
}: {
  showMaterials?: boolean;
  galleryName?: string;
}) {
  const previewMode = useStore((state) => state.previewMode);
  const width = useStore((state) => state.width);
  const height = useStore((state) => state.height);
  const activePresetId = useStore((state) => state.activePresetId);
  const ground = useStore((s) => (s.activeFloor === 0 ? s.walls : s.groundPlan.walls));
  const entrance = useStore((s) => s.entrance),
    stair = useStore((s) => s.upperFloors?.[0]?.stair),
    step = useStore((s) => s.stepSize);
  const valid = useMemo(() => {
    const walls = Array.isArray(ground) ? Object.fromEntries(ground.map((w) => [w.id, w])) : ground;
    const space = createWalkSpace(walls, width, height);
    if (stair) space.obstacles.push(bounds(stairRect(stair), width, height));
    return canWalkAt(entrance ?? getWalkEntrance(space, step), space);
  }, [ground, width, height, stair, entrance, step]);
  const activePreset = galleryPresets.find((preset) => preset.id === activePresetId);
  const viewport = useRef<HTMLDivElement>(null);
  const [walking, setWalking] = useState(false);
  const [size, setSize] = useState({ width: 640, height: 440 });
  useEffect(() => {
    if (!viewport.current) return;
    const observer = new ResizeObserver(([entry]) => {
      setSize({
        width: Math.max(1, Math.floor(entry.contentRect.width)),
        height: Math.max(1, Math.floor(entry.contentRect.height)),
      });
    });
    observer.observe(viewport.current);
    return () => observer.disconnect();
  }, []);

  return (
    <section className="preview-panel" aria-label="Gallery preview">
      <div className="preview-heading">
        <div>
          <span className="status-dot" />
          <h2 aria-live="polite">{activePreset?.name ?? 'Your generated gallery'}</h2>
        </div>
        <div>
          <span className="preview-mode-label">
            {previewMode === '3d' ? 'Perspective / 3D' : 'Floor plan / 2D'}
          </span>
          <button
            type="button"
            className="play-gallery-button"
            onClick={() => setWalking(true)}
            disabled={!valid}
            title={valid ? undefined : 'Choose a clear entrance in the floor plan'}
            aria-haspopup="dialog"
          >
            <PlayIcon /> Play
          </button>
        </div>
      </div>
      <FloorPicker manage={showMaterials} />
      <div className="canvas-stage">
        <div className="stage-label">
          <span className="stage-cross" aria-hidden="true">
            +
          </span>{' '}
          {width} × {height} m <span className="stage-area">/ {width * height} m²</span>
        </div>
        <div ref={viewport} className="canvas-viewport">
          {previewMode === '2d' ? (
            <Preview2d viewportWidth={size.width} viewportHeight={size.height} />
          ) : (
            <Preview3d paused={walking} />
          )}
        </div>
        <div className="stage-caption">
          <span>
            {previewMode === '3d' ? 'Drag to orbit · Scroll to zoom' : 'Your gallery, from above'}
          </span>
          <span className="orientation-marker" aria-hidden="true">
            N ↑
          </span>
        </div>
      </div>
      {showMaterials && (
        <>
          <TextureSelector />
          <FloorTextureSelector />
        </>
      )}
      {walking && (
        <EditorWalk
          name={galleryName ?? activePreset?.name ?? 'Your generated gallery'}
          onExit={() => setWalking(false)}
        />
      )}
    </section>
  );
}
