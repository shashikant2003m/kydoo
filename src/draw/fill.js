// Paint-bucket logic on raw RGBA pixels. No DOM in here, so it is easy to test.

// Grows every set pixel by `r` in all directions (square brush), one axis at a time.
function dilate(mask, w, h, r) {
  if (!r) return mask;
  const pass = (src, lines, length, at) => {
    const out = new Uint8Array(src.length);
    for (let line = 0; line < lines; line += 1) {
      let last = -Infinity;
      for (let i = 0; i < length; i += 1) { if (src[at(line, i)]) last = i; if (i - last <= r) out[at(line, i)] = 1; }
      last = Infinity;
      for (let i = length - 1; i >= 0; i -= 1) { if (src[at(line, i)]) last = i; if (last - i <= r) out[at(line, i)] = 1; }
    }
    return out;
  };
  return pass(pass(mask, h, w, (y, x) => y * w + x), w, h, (x, y) => y * w + x);
}

function spread(open, w, h, seed) {
  const done = new Uint8Array(w * h), stack = [seed];
  done[seed] = 1;
  const visit = (i) => { if (!done[i] && open[i]) { done[i] = 1; stack.push(i); } };
  while (stack.length) {
    const i = stack.pop(), x = i % w;
    if (x > 0) visit(i - 1);
    if (x < w - 1) visit(i + 1);
    if (i >= w) visit(i - w);
    if (i < w * (h - 1)) visit(i + w);
  }
  return done;
}

/**
 * Finds the area a click at (sx, sy) should paint.
 * gap: openings up to about twice this many pixels do not leak.
 * Returns { x, y, cols, rows, runs: [row, column, length, ...], behind } or null.
 */
export function floodRegion(data, w, h, sx, sy, { tolerance = 32, gap = 0 } = {}) {
  sx = Math.floor(sx); sy = Math.floor(sy);
  if (sx < 0 || sy < 0 || sx >= w || sy >= h) return null;
  const seed = sy * w + sx, s = seed * 4;
  // An empty area is painted behind the linework, which keeps the line edges smooth.
  const behind = data[s + 3] < 16;
  const limit = Math.min(96, 16 + tolerance);
  const match = new Uint8Array(w * h);
  for (let i = 0, p = 0; i < match.length; i += 1, p += 4) {
    match[i] = behind ? +(data[p + 3] <= limit) : +(
      Math.abs(data[p] - data[s]) <= tolerance && Math.abs(data[p + 1] - data[s + 1]) <= tolerance
      && Math.abs(data[p + 2] - data[s + 2]) <= tolerance && Math.abs(data[p + 3] - data[s + 3]) <= tolerance);
  }
  let area;
  if (gap) {
    const walls = dilate(match.map((v) => 1 - v), w, h, gap);
    const open = walls.map((v) => 1 - v);
    if (open[seed]) {
      area = spread(open, w, h, seed);
      area = dilate(area, w, h, gap).map((v, i) => v & match[i]); // back out to the real edges
    }
  }
  area ||= spread(match, w, h, seed);
  if (behind) area = dilate(area, w, h, 1); // tuck under the soft edge of the lines

  let minX = w, minY = h, maxX = -1, maxY = -1;
  const found = [];
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (!area[y * w + x]) continue;
      const start = x;
      while (x < w && area[y * w + x]) x += 1;
      found.push(y, start, x - start);
      minX = Math.min(minX, start); maxX = Math.max(maxX, x - 1); minY = Math.min(minY, y); maxY = y;
    }
  }
  if (maxX < 0) return null;
  for (let i = 0; i < found.length; i += 3) { found[i] -= minY; found[i + 1] -= minX; }
  return { x: minX, y: minY, cols: maxX - minX + 1, rows: maxY - minY + 1, runs: found, behind };
}

// Is the point (in the region's own pixels) painted?
export function inRuns(runs, col, row) {
  for (let i = 0; i < runs.length; i += 3) if (runs[i] === row && col >= runs[i + 1] && col < runs[i + 1] + runs[i + 2]) return true;
  return false;
}
