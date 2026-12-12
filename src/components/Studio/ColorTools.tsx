import { useEffect, useRef, useState } from 'react';
import { usePreference } from './preferences.ts';

type Sampler = new () => { open: () => Promise<{ sRGBHex: string }> };
export default function ColorTools({
  value,
  change,
  label,
}: {
  value: string;
  change: (color: string) => void;
  label: string;
}) {
  const [recent, save] = usePreference<string[]>(
    'colors',
    [],
    (a) => Array.isArray(a) && a.every((s) => /^#[a-f0-9]{6}$/i.test(s)),
  );
  const [failed, fail] = useState(false);
  const Sampler = (window as Window & { EyeDropper?: Sampler }).EyeDropper;
  const previous = useRef(value);
  useEffect(() => {
    if (previous.current === value) return;
    const id = window.setTimeout(() => {
      previous.current = value;
      if (/^#[a-f0-9]{6}$/i.test(value))
        save([value, ...recent.filter((c) => c !== value)].slice(0, 5));
    }, 250);
    return () => window.clearTimeout(id);
  }, [value, recent, save]);
  async function sample() {
    if (!Sampler) return;
    try {
      change((await new Sampler().open()).sRGBHex);
      fail(false);
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) fail(true);
    }
  }
  return (
    <div className="color-tools">
      {Sampler && (
        <button
          type="button"
          aria-label={'Sample ' + label}
          title="Sample a color from the screen"
          onClick={sample}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            width="17"
            height="17"
          >
            <path d="M5 15 14 6 18 10 9 19 3 21Z M11 5l8 8 M14 7l4-4a2.1 2.1 0 0 1 3 3l-4 4" />
          </svg>
        </button>
      )}
      {recent.map((color) => (
        <button
          type="button"
          key={color}
          title={'Reuse ' + color}
          aria-label={'Use ' + color + ' for ' + label}
          style={{ background: color }}
          onClick={() => change(color)}
        />
      ))}
      {failed && <small>Use the color swatch to choose a color.</small>}
    </div>
  );
}
