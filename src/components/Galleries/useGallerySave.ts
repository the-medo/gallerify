import { useCallback, useEffect, useRef, useState } from 'react';
import type { GallerySetup, SavedGallery } from '../../lib/gallery.ts';
import { galleries, galleryError, GalleryRequestError } from '../../lib/gallery-client.ts';
import { gallerySetupFrom, useStore } from '../../store/store.ts';

// Transient editor state (wall selection, window size) is excluded from the snapshot.
const setupSnapshot = (state: ReturnType<typeof useStore.getState>) =>
  JSON.stringify(gallerySetupFrom(state));
const title = (value: string) => value.trim() || 'Untitled gallery';

type GalleryDraft = { name: string; setup: GallerySetup };

export function useGallerySave(gallery: SavedGallery) {
  const [name, setName] = useState(gallery.name);
  const currentName = useRef(name);
  const snapshot = useStore(setupSnapshot);
  const saved = useRef({ name: gallery.name, setup: snapshot, revision: gallery.revision });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const copy = useRef<{ id: string; revision: number; pending: GalleryDraft | null } | null>(null);
  const copying = useRef(false);
  const allowExit = useRef(false);
  const pending = useRef<Promise<boolean> | null>(null);
  // A dropped response can leave a committed write unacknowledged.
  const unconfirmed = useRef<GalleryDraft | null>(null);
  const dirty =
    Boolean(unconfirmed.current) ||
    title(name) !== saved.current.name ||
    snapshot !== saved.current.setup;
  const hasChanges = useCallback(
    () =>
      Boolean(unconfirmed.current) ||
      title(currentName.current) !== saved.current.name ||
      setupSnapshot(useStore.getState()) !== saved.current.setup,
    [],
  );

  const save = useCallback((): Promise<boolean> => {
    if (pending.current) return pending.current;
    if (!hasChanges()) return Promise.resolve(true);
    const draft = {
      name: title(currentName.current),
      setup: gallerySetupFrom(useStore.getState()),
    };
    async function write(data: GalleryDraft) {
      unconfirmed.current = data;
      const { revision } = await galleries.save(
        gallery.id,
        saved.current.revision,
        data.name,
        data.setup,
      );
      saved.current = { name: data.name, setup: JSON.stringify(data.setup), revision };
      unconfirmed.current = null;
    }
    async function persist() {
      // Replay the exact write first so a retry can recover its revision even
      // when the user has already made more edits.
      if (unconfirmed.current) await write(unconfirmed.current);
      if (
        draft.name !== saved.current.name ||
        JSON.stringify(draft.setup) !== saved.current.setup
      ) {
        await write(draft);
      }
      return true;
    }
    setSaving(true);
    setError('');
    pending.current = persist()
      .catch((err) => {
        if (err instanceof GalleryRequestError && err.status < 500) unconfirmed.current = null;
        setError(galleryError(err));
        return false;
      })
      .finally(() => {
        pending.current = null;
        setSaving(false);
      });
    return pending.current;
  }, [gallery.id, hasChanges]);

  useEffect(() => {
    if (!dirty || saving || error) return;
    const timeout = window.setTimeout(() => void save(), 4000);
    return () => window.clearTimeout(timeout);
  }, [dirty, saving, error, snapshot, name, save]);
  useEffect(() => {
    const timer = window.setInterval(() => void save(), 60_000);
    return () => window.clearInterval(timer);
  }, [save]);

  useEffect(() => {
    if (!dirty && !saving) return;
    const warn = (event: BeforeUnloadEvent) => {
      if (!allowExit.current && (hasChanges() || pending.current)) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, saving, hasChanges]);

  return {
    name,
    dirty,
    saving,
    error,
    save,
    hasChanges,
    async saveCopy() {
      if (copying.current) return;
      copying.current = true;
      const record = copy.current ?? { id: crypto.randomUUID(), revision: 1, pending: null };
      copy.current = record;
      const draft = {
        name: title(currentName.current).slice(0, 93) + ' (copy)',
        setup: gallerySetupFrom(useStore.getState()),
      };
      async function write(data: GalleryDraft) {
        record.pending = data;
        const result = await galleries.save(record.id, record.revision, data.name, data.setup);
        record.revision = result.revision;
        record.pending = null;
      }
      try {
        await galleries.create(record.id);
        if (record.pending) await write(record.pending);
        await write(draft);
        if (
          JSON.stringify(draft.setup) !== setupSnapshot(useStore.getState()) ||
          draft.name !== title(currentName.current).slice(0, 93) + ' (copy)'
        ) {
          setError('Copy saved. You made further edits. Save the copy again to include them.');
          return;
        }
        allowExit.current = true;
        window.location.assign('/workshop/' + record.id);
      } catch (err) {
        setError(galleryError(err));
      } finally {
        copying.current = false;
      }
    },
    savedRevision: () => saved.current.revision,
    rename(value: string) {
      currentName.current = value;
      setName(value);
    },
  };
}
