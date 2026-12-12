import { worksInScene } from '../../lib/publication.ts';
import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import type { Exhibition } from '../../lib/publication.ts';
import { artworkMediaUrl, type DisplayArtwork } from '../../lib/artwork.ts';
import ArtworkInspection from '../Artwork/ArtworkInspection.tsx';
import './galleries.css';
import './publication.css';

const GalleryWalk = lazy(() => import('../Walking/GalleryWalk.tsx'));

function supportsWalk() {
  const probe = document.createElement('canvas');
  const gl = probe.getContext('webgl2') || probe.getContext('webgl');
  if (!gl) return false;
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return true;
}

// Keep the collection and its artwork dialogs usable if the renderer fails.
class WalkBoundary extends Component<{ children: ReactNode; onFailure: () => void }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onFailure();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export default function ExhibitionPage({ slug }: { slug: string }) {
  const [exhibit, setExhibit] = useState<Exhibition | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState('');
  const [start, setStart] = useState<string>();
  const [missing, setMissing] = useState(false);
  const [walking, setWalking] = useState(false);
  const [walkFailed, setWalkFailed] = useState(false);
  const [selected, setSelected] = useState<DisplayArtwork | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    setError('');
    async function open() {
      try {
        const response = await fetch('/api/exhibitions/' + encodeURIComponent(slug), {
          signal: controller.signal,
          credentials: 'omit',
        });
        if (!response.ok)
          throw new Error(
            response.status === 404
              ? 'This exhibition is unavailable.'
              : 'The exhibition could not be loaded.',
          );
        const data: Exhibition = await response.json();
        if (!controller.signal.aborted) {
          setExhibit(data);
          const id = new URLSearchParams(location.search).get('work');
          if (id) {
            const work = worksInScene(data.scene).find((p) => p.id === id);
            if (work) {
              if (supportsWalk()) {
                setStart(id);
                setWalking(true);
              } else {
                setWalkFailed(true);
                setSelected(data.artworks.find((a) => a.id === work.artworkId) ?? null);
              }
            } else setMissing(true);
          }
        }
      } catch (err) {
        if (!controller.signal.aborted)
          setError(err instanceof Error ? err.message : 'The exhibition could not be loaded.');
      }
    }
    void open();
    return () => controller.abort();
  }, [slug, attempt]);
  if (!exhibit)
    return (
      <main className="app-shell exhibition">
        <h1>{error || 'Opening exhibition…'}</h1>
        {error && <button onClick={() => setAttempt((n) => n + 1)}>Try again</button>}
      </main>
    );
  const { details, scene } = exhibit;
  const ids = new Set(worksInScene(scene).map((w) => w.artworkId));
  const artworks = exhibit.artworks.filter((a) => ids.has(a.id));
  return (
    <main className="app-shell exhibition">
      <header className="exhibition-intro">
        <div>
          {details.artist && <p className="exhibition-artist">{details.artist}</p>}
          <h1>{details.title}</h1>
          {details.introduction && <p>{details.introduction}</p>}
          {details.bio && <p>{details.bio}</p>}
          {details.contact && (
            <p>
              <a href={details.contact} rel="noreferrer">
                Artist website ↗
              </a>
            </p>
          )}
          {missing && (
            <p role="status">
              That artwork is no longer on display. Explore the current exhibition below.
            </p>
          )}
          <button
            className="library-create"
            onClick={() => {
              if (!supportsWalk()) {
                setWalkFailed(true);
                return;
              }
              setStart(undefined);
              setWalkFailed(false);
              setWalking(true);
            }}
          >
            Enter gallery
          </button>
          {walkFailed && (
            <p role="status">
              The 3D view is unavailable.{' '}
              {artworks.length
                ? 'Select an artwork below to inspect it.'
                : 'Open this exhibition in a browser with WebGL enabled.'}
            </p>
          )}
        </div>
        <img className="exhibition-cover" src={'/api/exhibitions/' + slug + '/cover'} alt="" />
      </header>
      {scene.experience && (
        <section className="exhibition-story">
          {scene.experience.introduction && <p>{scene.experience.introduction}</p>}
          {scene.experience.signature && <em>{scene.experience.signature}</em>}
          {scene.experience.chapters.map((chapter, i) => (
            <details key={i}>
              <summary>{chapter.name}</summary>
              <p>{chapter.description}</p>
              {chapter.quote && <blockquote>{chapter.quote}</blockquote>}
            </details>
          ))}
        </section>
      )}
      {artworks.length > 0 && (
        <section aria-labelledby="collection-title">
          <h2 id="collection-title">Artworks</h2>
          <div className="exhibition-grid">
            {artworks.map((art) => (
              <button
                key={art.id}
                type="button"
                aria-haspopup="dialog"
                onClick={() => setSelected(art)}
              >
                <img loading="lazy" alt="" src={artworkMediaUrl(art, 'thumbnail', slug)} />
                <strong>{art.title}</strong>
                {art.medium && <span>{art.medium}</span>}
              </button>
            ))}
          </div>
        </section>
      )}
      {walking && (
        <WalkBoundary
          onFailure={() => {
            setWalkFailed(true);
            setWalking(false);
            if (start)
              setSelected(
                artworks.find(
                  (a) => a.id === worksInScene(scene).find((p) => p.id === start)?.artworkId,
                ) ?? null,
              );
          }}
        >
          <Suspense fallback={<p role="status">Loading 3D view…</p>}>
            <GalleryWalk
              name={details.title}
              startId={start}
              artist={details.artist}
              setup={scene}
              slug={slug}
              artworks={Object.fromEntries(exhibit.artworks.map((a) => [a.id, a]))}
              onExit={() => setWalking(false)}
            />
          </Suspense>
        </WalkBoundary>
      )}
      {selected && (
        <ArtworkInspection
          artwork={selected}
          artist={scene.experience?.artist || details.artist}
          slug={slug}
          placementId={worksInScene(scene).find((p) => p.artworkId === selected.id)?.id}
          onVisit={
            walkFailed
              ? undefined
              : () => {
                  if (!supportsWalk()) {
                    setWalkFailed(true);
                    return;
                  }
                  setStart(worksInScene(scene).find((p) => p.artworkId === selected.id)?.id);
                  setSelected(null);
                  setWalkFailed(false);
                  setWalking(true);
                }
          }
          onClose={() => setSelected(null)}
        />
      )}
    </main>
  );
}
