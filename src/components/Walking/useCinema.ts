import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

// The document can enter fullscreen while a modal stays on its top layer.
// Only leave fullscreen when this walk requested it.
export function useCinema(
  dialog: RefObject<HTMLDialogElement>,
  ready: boolean,
  playing: boolean,
  inspecting: boolean,
) {
  const [cinema, setCinema] = useState(true);
  const [hidden, hide] = useState(false);
  const [fullscreen, showFullscreen] = useState(!!document.fullscreenElement);
  const [error, setError] = useState('');
  const owns = useRef(false);
  const timer = useRef<number>();
  const keyboard = useRef(false);
  const wake = useCallback(() => {
    hide(false);
    window.clearTimeout(timer.current);
    if (!ready || !cinema || inspecting || keyboard.current) return;
    timer.current = window.setTimeout(
      () => {
        if (
          dialog.current?.querySelector('.chapter-text') ||
          dialog.current?.querySelector('select:focus,input:focus')
        )
          return;
        hide(true);
      },
      playing ? 2750 : 6000,
    );
  }, [cinema, ready, inspecting, playing, dialog]);
  useEffect(() => {
    wake();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Tab') keyboard.current = true;
      if (
        inspecting ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.repeat ||
        (e.target instanceof HTMLElement && e.target.closest('input,textarea,select'))
      )
        return;
      if (e.code === 'KeyH' && ready) {
        window.clearTimeout(timer.current);
        hide((old) => !old);
      } else wake();
    };
    const pointer = () => {
      keyboard.current = false;
      wake();
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && !document.pointerLockElement) pointer();
    };
    window.addEventListener('keydown', key, true);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerdown', pointer, true);
    window.addEventListener('click', wake, true);
    return () => {
      window.clearTimeout(timer.current);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerdown', pointer, true);
      window.removeEventListener('click', wake, true);
    };
  }, [dialog, inspecting, ready, wake]);
  useEffect(() => {
    const sync = () => {
      showFullscreen(!!document.fullscreenElement);
      if (!document.fullscreenElement) owns.current = false;
    };
    document.addEventListener('fullscreenchange', sync);
    return () => {
      document.removeEventListener('fullscreenchange', sync);
      if (owns.current && document.fullscreenElement === document.documentElement)
        void document.exitFullscreen().catch(() => {});
    };
  }, []);
  const toggle = async () => {
    setError('');
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else {
        await document.documentElement.requestFullscreen();
        owns.current = true;
        if (!dialog.current) await document.exitFullscreen();
      }
    } catch {
      setError('Fullscreen is unavailable in this browser.');
    }
  };
  return { cinema, setCinema, hidden, fullscreen, toggle, error, wake };
}
