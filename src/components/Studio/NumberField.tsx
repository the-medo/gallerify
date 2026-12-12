import { useRef, type ComponentPropsWithoutRef } from 'react';

// Only draft values are scrubbed. The parent editor commits the complete change once.
export default function NumberField(props: ComponentPropsWithoutRef<'input'>) {
  const drag = useRef<{ x: number; start: number }>();
  function write(el: HTMLInputElement, value: number) {
    const min = el.min ? Number(el.min) : -Infinity,
      max = el.max ? Number(el.max) : Infinity;
    el.valueAsNumber = Number(Math.max(min, Math.min(max, value)).toFixed(5));
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }
  return (
    <input
      {...props}
      type="number"
      title="Drag horizontally to adjust or click to type. Hold Shift for larger steps."
      onPointerDown={(e) => {
        const el = e.currentTarget;
        if (e.button !== 0 || !e.isPrimary || el.readOnly || !isFinite(el.valueAsNumber)) return;
        drag.current = { x: e.clientX, start: el.valueAsNumber };
        el.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (!drag.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
        const steps = Math.trunc((e.clientX - drag.current.x) / 7);
        const step = Number(e.currentTarget.step) || 0.01;
        write(e.currentTarget, drag.current.start + steps * step * (e.shiftKey ? 10 : 1));
      }}
      onLostPointerCapture={() => (drag.current = undefined)}
      onPointerCancel={(e) => {
        if (drag.current) write(e.currentTarget, drag.current.start);
      }}
    />
  );
}
