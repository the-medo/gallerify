import { useEffect, useRef, useState } from 'react';
import { libraryModels, type LibraryModel } from '../../lib/model-library.ts';
import ModelShelf from './ModelShelf.tsx';
import { useStore } from '../../store/store.ts';

export default function ModelLibrary({
  selected,
  onChoose,
}: {
  selected?: string;
  onChoose: (id?: string) => void;
}) {
  const [entries, setEntries] = useState<LibraryModel[]>([]);
  const [busy, setBusy] = useState(true);
  const [message, notify] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const used = useStore(
    (s) => !!selected && s.experience?.objects.some((o) => o.modelId === selected),
  );
  useEffect(() => {
    let active = true;
    libraryModels
      .list()
      .then(
        (data) => {
          if (active) setEntries(data);
        },
        () => {
          if (active) notify('Could not load the model library.');
        },
      )
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, []);
  async function upload(files: File[]) {
    if (!files.length) return;
    setBusy(true);
    notify('Checking model…');
    try {
      const model = await libraryModels.import(files);
      setEntries((e) => [model, ...e]);
      if (input.current) onChoose(model.id);
      notify('Added to your private model library.');
    } catch (error) {
      notify(
        error instanceof SyntaxError
          ? 'The glTF document is not valid JSON.'
          : (error as Error).message,
      );
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (!selected || !window.confirm('Delete this model from your account library?')) return;
    setBusy(true);
    notify('');
    try {
      await libraryModels.remove(selected);
      setEntries((e) => e.filter((m) => m.id !== selected));
      useStore.setState((s) => {
        const keep = (entry: (typeof s.past)[number]) =>
          !entry.setup.experience?.objects.some((o) => o.modelId === selected);
        return { past: s.past.filter(keep), future: s.future.filter(keep) };
      });
      if (input.current) onChoose();
    } catch (error) {
      notify((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="model-library">
      <label>
        3D model
        <select
          value={selected ?? ''}
          disabled={busy}
          onChange={(e) => {
            onChoose(e.target.value || undefined);
            notify('');
          }}
        >
          <option value="">Select from your library</option>
          {entries.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name} · {m.format.toUpperCase()}
            </option>
          ))}
        </select>
      </label>
      {entries.length > 0 && (
        <ModelShelf
          entries={entries.map((m) => ({ kind: 'custom', name: m.name, modelId: m.id }))}
          selected={selected}
          choose={(e) => onChoose(e.modelId)}
        />
      )}
      <div className="studio-controls">
        <input
          hidden
          aria-label="Upload 3D model"
          type="file"
          multiple
          ref={input}
          accept=".glb,.gltf,.bin,.png,.jpeg,.jpg"
          onChange={(e) => {
            void upload(Array.from(e.target.files ?? []));
            e.target.value = '';
          }}
        />
        <button disabled={busy} onClick={() => input.current?.click()}>
          Import GLB / glTF
        </button>
        {selected && (
          <button disabled={busy || used} onClick={remove}>
            Delete from library
          </button>
        )}
      </div>
      <small>
        Static glTF 2.0 · 20 MB. Select the .gltf, buffers and PNG or JPEG textures together or use
        an embedded .glb.
      </small>
      {message && <small role="status">{message}</small>}
    </div>
  );
}
