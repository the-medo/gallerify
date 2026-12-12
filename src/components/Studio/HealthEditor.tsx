import { useEffect, useMemo, useState } from 'react';
import { gallerySetupFrom, useStore } from '../../store/store.ts';
import { floorName } from '../../utils/floors.ts';
import {
  galleryHealth,
  mediaChecks,
  type HealthIssue,
  type MediaCheck,
} from '../../utils/galleryHealth.ts';
import './health.css';

const review = (issue: HealthIssue) => issue.category === 'Overlap' || issue.category === 'View';
export default function HealthEditor({ jump }: { jump: (issue: HealthIssue) => void }) {
  const s = useStore();
  const scene = useMemo(() => gallerySetupFrom(s), [s]);
  const checks = useMemo(() => mediaChecks(scene, s.artworks), [scene, s.artworks]);
  const [results, setResults] = useState<MediaCheck[]>();
  const [attempt, retry] = useState(0);
  const [filter, choose] = useState<'All' | 'Needs attention' | 'Review'>('All');
  useEffect(() => {
    const controller = new AbortController();
    const failed: MediaCheck[] = [];
    setResults(undefined);
    let next = 0;
    async function check() {
      while (next < checks.length && !controller.signal.aborted) {
        const resource = checks[next++];
        try {
          const response = await fetch(resource.url, {
            method: 'HEAD',
            cache: 'no-store',
            signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
          });
          if (!response.ok) failed.push(resource);
        } catch {
          if (!controller.signal.aborted) failed.push(resource);
        }
      }
    }
    void Promise.all(Array.from({ length: 4 }, check)).then(() => {
      if (!controller.signal.aborted) setResults(failed);
    });
    return () => controller.abort();
  }, [checks, attempt]);
  const issues = useMemo(
    () => galleryHealth(scene, s.artworks, results),
    [scene, s.artworks, results],
  );
  const attention = issues.filter((i) => !review(i)),
    notes = issues.filter(review);
  const shown =
    filter === 'All' ? [...attention, ...notes] : filter === 'Review' ? notes : attention;
  return (
    <section className="studio-section health" aria-label="Gallery health">
      <div className="studio-controls">
        <h3>Gallery health</h3>
        <button onClick={() => retry((n) => n + 1)}>Check again</button>
      </div>
      <p role="status">
        {results ? checks.length + ' media files checked' : 'Checking media…'} ·{' '}
        {scene.placements.length} wall works · {scene.tour?.length ?? 0} tour stops
      </p>
      <div className="studio-controls" aria-label="Filter findings">
        {(['All', 'Needs attention', 'Review'] as const).map((name, i) => (
          <button key={name} onClick={() => choose(name)} aria-pressed={name === filter}>
            {name} · {[issues.length, attention.length, notes.length][i]}
          </button>
        ))}
      </div>
      <p>Choose a finding to open it. Overlaps and off-center views are optional to review.</p>
      {!shown.length && results && (
        <strong>{issues.length ? 'No findings in this group.' : 'No issues found.'}</strong>
      )}
      <ul>
        {shown.map((issue, i) => (
          <li key={issue.category + '-' + (issue.id ?? issue.stop ?? i)}>
            <button
              className="health-issue"
              data-review={review(issue)}
              onClick={() => jump(issue)}
            >
              <span>{issue.category}</span>
              <span>
                <strong>{issue.title}</strong>
                <small>{issue.detail}</small>
              </span>
              <span>{floorName(issue.floor)} ↗</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
