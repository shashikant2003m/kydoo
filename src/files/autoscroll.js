// While something is being dragged, a list scrolls when the pointer is near or past its top or bottom edge.
export function scrollerOf(el) {
  for (; el && el !== document.body; el = el.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight) return el;
  }
  return null;
}
// Runs every frame until the returned function is called. `frame` hears when something moved.
export function autoScroll(find, pointer, frame) {
  let id;
  const tick = () => {
    const el = find(), at = pointer();
    if (el && at) {
      const r = el.getBoundingClientRect(), edge = 40;
      const past = at.y > r.bottom - edge ? at.y - (r.bottom - edge) : at.y < r.top + edge ? at.y - (r.top + edge) : 0;
      if (past && at.x >= r.left && at.x <= r.right) el.scrollTop += Math.sign(past) * Math.min(28, Math.ceil(Math.abs(past) / 3));
    }
    frame?.();
    id = requestAnimationFrame(tick);
  };
  id = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(id);
}
