import HealthEditor from './HealthEditor.tsx';
import type { HealthIssue } from '../../utils/galleryHealth.ts';
import RoomsEditor from './RoomsEditor.tsx';
import Commands from './Commands.tsx';
import WalkEditor from './WalkEditor.tsx';
import LayersEditor from './LayersEditor.tsx';
import VersionsEditor from './VersionsEditor.tsx';
import AtmosphereEditor from './AtmosphereEditor.tsx';
import InteriorsEditor, { type InteriorMode } from './InteriorsEditor.tsx';
import ArrangeEditor from './ArrangeEditor.tsx';
import ObjectEditor from './ObjectEditor.tsx';
import ArchitectureEditor from './ArchitectureEditor.tsx';
import LightingEditor from './LightingEditor.tsx';
import FloorPicker from './FloorPicker.tsx';
import { useStore } from '../../store/store.ts';
import { useEffect, useRef, useState } from 'react';
import History from './History.tsx';
import WallEditor from './WallEditor.tsx';
import FloorEditor from './FloorEditor.tsx';
import HangEditor from './HangEditor.tsx';
import TourEditor from './TourEditor.tsx';
import ExportEditor from './ExportEditor.tsx';
import GenerateEditor from './GenerateEditor.tsx';
import ExperienceEditor from './ExperienceEditor.tsx';
import './studio.css';
const sections = {
  Space: ['Floor plan', 'Rooms', 'Architecture', 'Interiors', 'Lighting', 'Atmosphere'],
  Exhibit: ['Generate', 'Auto hang', 'Wall view', 'Story'],
  Objects: ['Decor', 'Lamps', 'Arrange', 'Layers'],
  Review: ['Health check', 'First person', 'Tour', 'Export', 'Versions'],
} as const;
const tour = [
  [
    'Rooms',
    'Pick a room on the plan. Try a style and compare it with your current design before applying.',
  ],
  [
    'Decor',
    'Choose a model and tap the plan to preview its position. Place it when the outline is clear.',
  ],
  [
    'Arrange',
    'Select pieces and press G to move them with the arrow keys. Press Enter to apply or Escape to cancel.',
  ],
  ['Layers', 'Select a piece to rename it. Try hiding it or locking its position.'],
  ['Versions', 'Open Session history to revisit a change, or give this version a name.'],
] as const;
type Tab = (typeof sections)[keyof typeof sections][number];
export default function Studio({
  inspect,
  health,
  galleryId,
  name,
  save,
  revision,
}: {
  health: number;
  inspect: (request: { id: string; message: string }) => void;
  galleryId: string;
  name: string;
  save: () => Promise<boolean>;
  revision: () => number;
}) {
  const floor = useStore((s) => s.activeFloor);
  const [interiorMode, setInteriorMode] = useState<InteriorMode>('Room finishes');
  const [open, setOpen] = useState(false),
    [tab, setTab] = useState<Tab>('Wall view');
  const [step, guide] = useState(-1);
  const [highlight, mark] = useState<HealthIssue>();
  useEffect(() => {
    if (health) {
      guide(-1);
      setTab('Health check');
      setOpen(true);
    }
  }, [health]);
  function jump(issue: HealthIssue) {
    const s = useStore.getState();
    if (s.activeFloor !== issue.floor) s.switchFloor(issue.floor);
    if (issue.target === 'piece' && issue.id) {
      s.setPreviewMode('3d');
      inspect({ id: issue.id, message: issue.detail });
      close();
      return;
    }
    mark(issue);
    setTab(
      issue.target === 'tour'
        ? 'Tour'
        : issue.target === 'panorama'
        ? 'Atmosphere'
        : issue.target === 'layers'
        ? 'Layers'
        : 'Floor plan',
    );
  }
  useEffect(() => {
    if (!highlight) return;
    const element = dialog.current?.querySelector<HTMLElement>('[data-health-focus=true]');
    element?.focus({ preventScroll: true });
    element?.scrollIntoView({ block: 'center' });
  }, [highlight]);
  function visit(index: number) {
    const target = tour[index];
    guide(target ? index : -1);
    if (target) {
      setTab(target[0]);
      setOpen(true);
      dialog.current?.scrollTo(0, 0);
    }
  }
  function close() {
    mark(undefined);
    guide(-1);
    setOpen(false);
  }
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!open) return;
    const d = dialog.current!;
    d.showModal();
    return () => d.close();
  }, [open]);
  return (
    <>
      <button className="studio-open" onClick={() => setOpen(true)}>
        Studio tools
      </button>
      <Commands
        start={() => visit(0)}
        tabs={Object.values(sections).flat()}
        openTool={(tool: Tab) => {
          guide(-1);
          mark(undefined);
          setTab(tool);
          setOpen(true);
        }}
        closeStudio={close}
      />
      {open && (
        <dialog
          className="studio-dialog"
          ref={dialog}
          aria-label="Studio tools"
          onCancel={(e) => {
            e.preventDefault();
            close();
          }}
        >
          <header>
            <h2>Studio tools</h2>
            <History />
            {step < 0 && (
              <button title="Take a five-step tour of the editor" onClick={() => visit(0)}>
                Editor guide
              </button>
            )}
            <button onClick={close}>Close studio</button>
          </header>
          {step >= 0 && (
            <aside aria-label="Editor guide" className="editor-guide studio-controls">
              <strong>
                {step + 1} / {tour.length} · {tour[step][0]}
              </strong>
              <span aria-live="polite">{tour[step][1]}</span>
              <button onClick={() => guide(-1)}>Skip guide</button>
              {step > 0 && <button onClick={() => visit(step - 1)}>Back</button>}
              <button onClick={() => visit(step + 1)}>
                {step === tour.length - 1 ? 'Finish guide' : 'Next step'}
              </button>
            </aside>
          )}
          <nav aria-label="Studio tools" className="studio-categories">
            {Object.entries(sections).map(([name, tabs]) => (
              <div key={name} role="group" aria-label={name}>
                <span>{name}</span>
                {tabs.map((t) => (
                  <button
                    key={t}
                    aria-pressed={tab === t}
                    onClick={() => {
                      if (t !== tab) setInteriorMode('Room finishes');
                      if (tab !== t) guide(-1);
                      mark(undefined);
                      setTab(t);
                    }}
                  >
                    {t}
                  </button>
                ))}
              </div>
            ))}
          </nav>
          {(tab === 'Floor plan' ||
            tab === 'Rooms' ||
            tab === 'Architecture' ||
            tab === 'Interiors' ||
            tab === 'Wall view' ||
            tab === 'Auto hang' ||
            tab === 'Story' ||
            tab === 'Decor' ||
            tab === 'Lamps' ||
            tab === 'Arrange' ||
            tab === 'Layers' ||
            tab === 'Lighting' ||
            tab === 'Atmosphere') && <FloorPicker manage={tab === 'Floor plan'} />}
          {tab === 'Health check' ? (
            <HealthEditor jump={jump} />
          ) : tab === 'Rooms' ? (
            <RoomsEditor key={floor} />
          ) : tab === 'First person' ? (
            <WalkEditor />
          ) : tab === 'Versions' ? (
            <VersionsEditor galleryId={galleryId} save={save} revision={revision} />
          ) : tab === 'Layers' ? (
            <LayersEditor key={floor} initialId={highlight?.id} />
          ) : tab === 'Atmosphere' ? (
            <AtmosphereEditor key={floor} />
          ) : tab === 'Architecture' ? (
            <ArchitectureEditor
              key={floor}
              showRoof={() => {
                guide(-1);
                setInteriorMode('Rooflights');
                setTab('Interiors');
              }}
            />
          ) : tab === 'Interiors' ? (
            <InteriorsEditor key={floor} mode={interiorMode} choose={setInteriorMode} />
          ) : tab === 'Arrange' ? (
            <ArrangeEditor key={floor} />
          ) : tab === 'Lamps' ? (
            <ObjectEditor key={floor} lamps />
          ) : tab === 'Lighting' ? (
            <LightingEditor key={floor} />
          ) : tab === 'Story' || tab === 'Decor' ? (
            <ExperienceEditor key={tab + floor} decor={tab === 'Decor'} />
          ) : tab === 'Generate' ? (
            <GenerateEditor onApply={close} />
          ) : tab === 'Wall view' ? (
            <WallEditor key={floor} />
          ) : tab === 'Floor plan' ? (
            <FloorEditor key={floor} />
          ) : tab === 'Auto hang' ? (
            <HangEditor key={floor} />
          ) : tab === 'Tour' ? (
            <TourEditor initialStop={highlight?.stop} />
          ) : (
            <ExportEditor galleryId={galleryId} name={name} />
          )}
        </dialog>
      )}
    </>
  );
}
