import { useEffect, useRef, useState } from 'react';
import History from './History.tsx';
import WallEditor from './WallEditor.tsx';
import FloorEditor from './FloorEditor.tsx';
import HangEditor from './HangEditor.tsx';
import TourEditor from './TourEditor.tsx';
import ExportEditor from './ExportEditor.tsx';
import './studio.css';
const tabs = ['Wall view', 'Floor plan', 'Auto hang', 'Tour', 'Export'] as const;
export default function Studio({ galleryId, name }: { galleryId: string; name: string }) {
  const [open, setOpen] = useState(false),
    [tab, setTab] = useState<(typeof tabs)[number]>('Wall view');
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
      {open && (
        <dialog
          className="studio-dialog"
          ref={dialog}
          aria-label="Studio tools"
          onCancel={(e) => {
            e.preventDefault();
            setOpen(false);
          }}
        >
          <header>
            <h2>Studio tools</h2>
            <History />
            <button onClick={() => setOpen(false)}>Close studio</button>
          </header>
          <nav aria-label="Studio tools">
            {tabs.map((t) => (
              <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>
                {t}
              </button>
            ))}
          </nav>
          {tab === 'Wall view' ? (
            <WallEditor />
          ) : tab === 'Floor plan' ? (
            <FloorEditor />
          ) : tab === 'Auto hang' ? (
            <HangEditor />
          ) : tab === 'Tour' ? (
            <TourEditor />
          ) : (
            <ExportEditor galleryId={galleryId} name={name} />
          )}
        </dialog>
      )}
    </>
  );
}
