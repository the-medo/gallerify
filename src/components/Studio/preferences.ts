import { useState, useCallback, useEffect } from 'react';

// Preferences are local to the editor on this device. Storage may be disabled.
export function readPreference<T>(
  name: string,
  fallback: T,
  valid: (value: T) => boolean = (value) => typeof value === typeof fallback,
): T {
  try {
    const value = JSON.parse(localStorage.getItem('gallerify.editor.' + name) ?? 'null');
    if (value != null && valid(value)) return value;
  } catch {
    /* use the default */
  }
  return fallback;
}
export function usePreference<T>(name: string, fallback: T, valid?: (value: T) => boolean) {
  const [current, update] = useState<T>(() => readPreference(name, fallback, valid));
  useEffect(() => {
    const refresh = (e: Event) => update((e as CustomEvent<T>).detail);
    window.addEventListener('editor:' + name, refresh);
    return () => window.removeEventListener('editor:' + name, refresh);
  }, [name]);
  const set = useCallback(
    (value: T) => {
      window.dispatchEvent(new CustomEvent('editor:' + name, { detail: value }));
      try {
        localStorage.setItem('gallerify.editor.' + name, JSON.stringify(value));
      } catch {
        /* session only */
      }
    },
    [name],
  );
  return [current, set] as const;
}
