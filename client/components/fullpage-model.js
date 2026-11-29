export const FULLPAGE_ANCHORS = Object.freeze(['intro', 'about', 'business', 'notice', 'contact', 'outro']);
export const FULLPAGE_DURATION = 700;

export function sectionFromHash(hash) {
  let anchor;
  try { anchor = decodeURIComponent(hash.replace(/^#/, '')); } catch { return null; }
  const index = FULLPAGE_ANCHORS.indexOf(anchor);
  if (index >= 0) return index;
  if (/^section[0-5]$/.test(anchor)) return Number(anchor.slice(-1));
  return anchor === 'fullpage' ? 0 : null;
}

// The last, automatic-height section aligns with the bottom of the viewport.
export function sectionOffset(heights, index, viewportHeight) {
  const total = heights.reduce((sum, height) => sum + height, 0);
  const target = heights.slice(0, Math.max(0, Math.min(index, heights.length - 1)))
    .reduce((sum, height) => sum + height, 0);
  return Math.max(0, Math.min(target, total - viewportHeight));
}

export function touchDirection(start, current, viewportHeight) {
  const y = start.y - current.y;
  const x = start.x - current.x;
  return Math.abs(y) > viewportHeight * 0.05 && Math.abs(y) > Math.abs(x)
    ? Math.sign(y) : 0;
}

// Consume a trackpad fling once, including its inertial tail. A new gesture or
// a deliberate reversal can move again after the section transition completes.
export function createWheelGesture() {
  let lastTime = -Infinity;
  let sum = 0;
  let consumed = false;
  return {
    feed(delta, mode, height, time, locked = false) {
      const pixels = delta * (mode === 1 ? 16 : mode === 2 ? height : 1);
      if (!pixels) return 0;
      if (time - lastTime > 160 || sum && Math.sign(pixels) !== Math.sign(sum)) {
        sum = 0;
        consumed = false;
      }
      lastTime = time;
      sum += pixels;
      if (locked) consumed = true;
      if (consumed || Math.abs(sum) < 20) return 0;
      consumed = true;
      return Math.sign(sum);
    },
  };
}
