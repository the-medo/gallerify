export function isTyping(event: KeyboardEvent) {
  return (
    event.isComposing ||
    event.altKey ||
    event.defaultPrevented ||
    (event.target instanceof Element &&
      !!event.target.closest('input, textarea, select, [contenteditable=true]'))
  );
}
