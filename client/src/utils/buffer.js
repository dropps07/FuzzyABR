const MAX_BUFFER_S = 30;
export function getBufferAhead(video) {
  if (!video) return null;
  // Player exists but has no data yet (stream loading or dead): buffer
  // ahead is honestly 0. Returning null here used to suppress every
  // decision poll, so a dead stream also froze the whole dashboard.
  if (video.readyState < 2) return 0;
  const t = video.currentTime;
  const r = video.buffered;
  for (let i = 0; i < r.length; i++) {
    if (r.start(i) <= t && t < r.end(i)) return Math.min(r.end(i) - t, MAX_BUFFER_S);
  }
  return 0;
}
