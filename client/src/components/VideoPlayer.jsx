import { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';

// Stream sources, most reliable first. The old default (Red Bull TV
// live) died silently: its master playlist still answers 200, but it is
// stale (last modified 2026-11-14) and every variant playlist 404s, so
// the ladder loaded and playback never started (verified 2026-12-15).
// Default is now Mux's public Big Buck Bunny test stream (5 levels,
// 184p-1080p, CORS open, variant + segments verified 200), with
// Unified Streaming's Tears of Steel as automatic fallback. Red Bull
// stays selectable in case the channel comes back.
export const STREAM_SOURCES = [
  {
    id: 'safari',
    label: 'Safari (live)',
    url: 'https://dqga3jatxofgx.cloudfront.net/WildEarth.m3u8',
  },
  {
    id: 'cars',
    label: 'Cars (live)',
    url: 'https://amg01258-raycomsports-powernationau-samsungau-18bwc.amagi.tv/playlist.m3u8',
  },
  {
    id: 'bbb',
    label: 'Big Buck Bunny',
    url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
  },
  {
    id: 'tos',
    label: 'Tears of Steel',
    url: 'https://demo.unified-streaming.com/k8s/features/stable/video/tears-of-steel/tears-of-steel.ism/.m3u8',
  },
  {
    id: 'redbull',
    label: 'Red Bull TV (live)',
    url: 'https://rbmn-live.akamaized.net/hls/live/590964/BoRB-AT/master.m3u8',
  },
];

export default function VideoPlayer({ videoRef, selectedQuality, onLevelsChange, onLevelChange }) {
  const hlsRef = useRef(null);
  const [levels, setLevels] = useState([]);
  const [currentLevel, setCurrentLevel] = useState(null);
  const [streamError, setStreamError] = useState(false);
  const [sourceIndex, setSourceIndex] = useState(0);
  const [notice, setNotice] = useState(null);

  // (Re)create hls.js whenever the chosen source changes. On a fatal
  // error: recover in place first (network -> startLoad, media ->
  // recoverMediaError, each capped), then fall through to the next
  // source automatically, and only show the error banner when every
  // source has failed.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    setStreamError(false);
    setCurrentLevel(null);

    if (Hls.isSupported()) {
      const hls = new Hls();
      hlsRef.current = hls;
      let networkRetries = 0;
      let mediaRetries = 0;
      hls.loadSource(STREAM_SOURCES[sourceIndex].url);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, (event, data) => {
        setLevels(data.levels);
        if (onLevelsChange) onLevelsChange(data.levels);
        video.muted = true; // muted autoplay is allowed; unmuted is not
        video.play().catch(() => {});
      });

      hls.on(Hls.Events.LEVEL_SWITCHED, (event, data) => {
        setCurrentLevel(data.level);
        if (onLevelChange) onLevelChange(data.level);
      });

      hls.on(Hls.Events.ERROR, (event, data) => {
        if (!data.fatal) return;
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR && networkRetries < 2) {
          networkRetries += 1;
          hls.startLoad();
          return;
        }
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRetries < 1) {
          mediaRetries += 1;
          hls.recoverMediaError();
          return;
        }
        if (sourceIndex < STREAM_SOURCES.length - 1) {
          setNotice(
            `${STREAM_SOURCES[sourceIndex].label} unavailable — switched to ${STREAM_SOURCES[sourceIndex + 1].label}.`
          );
          setSourceIndex(sourceIndex + 1);
        } else {
          setStreamError(true);
        }
      });

      return () => {
        hls.destroy();
        if (hlsRef.current === hls) hlsRef.current = null;
      };
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      // Safari has native HLS support, no hls.js needed.
      video.src = STREAM_SOURCES[sourceIndex].url;
      const onError = () => {
        if (sourceIndex < STREAM_SOURCES.length - 1) {
          setNotice(
            `${STREAM_SOURCES[sourceIndex].label} unavailable — switched to ${STREAM_SOURCES[sourceIndex + 1].label}.`
          );
          setSourceIndex(sourceIndex + 1);
        } else {
          setStreamError(true);
        }
      };
      video.addEventListener('error', onError);
      return () => video.removeEventListener('error', onError);
    }
  }, [videoRef, onLevelsChange, onLevelChange, sourceIndex]);

  // Whenever the fuzzy engine's decision changes, map it to the
  // closest available HLS quality level and switch to it.
  useEffect(() => {
    const hls = hlsRef.current;
    if (!hls || !selectedQuality || levels.length === 0) return;

    let closestIndex = 0;
    let closestDiff = Infinity;
    levels.forEach((lvl, i) => {
      const diff = Math.abs(lvl.height - selectedQuality);
      if (diff < closestDiff) {
        closestDiff = diff;
        closestIndex = i;
      }
    });

    if (hls.nextLevel !== closestIndex) {
      hls.nextLevel = closestIndex;
    }
  }, [selectedQuality, levels]);

  const playingLevel =
    levels.length > 0 && currentLevel !== null ? levels[currentLevel] : null;

  return (
    <div className="video-wrapper">
      <video ref={videoRef} controls muted playsInline style={{ width: '100%', maxWidth: '720px' }} />
      <div className="stream-switcher" role="group" aria-label="Stream source">
        {STREAM_SOURCES.map((source, i) => (
          <button
            key={source.id}
            type="button"
            className={i === sourceIndex ? 'active' : ''}
            onClick={() => {
              setNotice(null);
              setSourceIndex(i);
            }}
          >
            {source.label}
          </button>
        ))}
      </div>
      <div className={`now-playing${streamError ? ' now-playing-error' : ''}`} role="status">
        <span className="now-playing-badge" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none">
            <path
              d="M8.5 5.8v12.4L19 12 8.5 5.8z"
              fill="#fff"
              stroke="#fff"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
          </svg>
        </span>
        <span className="now-playing-text">
          {streamError
            ? 'All streams unavailable right now — try reloading the page.'
            : notice
              ? notice
              : playingLevel
                ? `Now playing: ${playingLevel.height}p`
                : 'Loading stream...'}
        </span>
      </div>
    </div>
  );
}
