// src/api/abrClient.js
//
// The server URL comes from the build environment when hosted
// (Render static site: REACT_APP_SERVER_URL) and falls back to the local
// dev server. Create React App inlines REACT_APP_* vars at BUILD time, so
// a hosted build must be built with the var set — it cannot be changed
// at runtime afterwards.
const SERVER = (process.env.REACT_APP_SERVER_URL || 'http://127.0.0.1:8000').replace(/\/$/, '');
const API_URL = `${SERVER}/api/network-status`;
const HEALTH_URL = `${SERVER}/api/health`;

// The fuzzy engine's own URL — the wake-up ping below hits it, and the
// unreachable popup in App.jsx links to it. Same pattern as SERVER:
// REACT_APP_ENGINE_URL at build time, otherwise the deployed engine —
// the ping only matters for the hosted demo (a local engine never
// sleeps), so the deployed URL is the default, not localhost.
// Override with REACT_APP_ENGINE_URL if the engine ever moves.
export const ENGINE_URL = (process.env.REACT_APP_ENGINE_URL || 'https://fuzzyabr-engine.onrender.com').replace(/\/$/, '');
const ENGINE_HEALTH_URL = `${ENGINE_URL}/health`;

// Wake the sleeping engine: one GET at its /health on page load, result
// ignored. Render's free tier sleeps the engine after 15 idle minutes
// (~13s to wake); the server's polls alone never wake it, so a first
// visitor would sit on "Engine unreachable" until something hits the
// engine directly. This is that hit. Fire-and-forget — it never throws,
// never blocks the UI, and a failure just means the server's polls keep
// trying as before.
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function ping(url, timeoutMs) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { cache: 'no-store', signal: ctrl.signal });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

// Retry with backoff for ~90s: a single fire-and-forget ping can land
// while Render is still spinning the container up and get reset, after
// which nothing re-pinged and the badge sat on "unreachable" for the
// full 30s health-poll interval (or longer). Also pings the server's
// own health route so a sleeping server wakes in parallel, not after
// the engine. Resolves true once the engine answers; never throws.
export async function wakeEngine() {
  ping(HEALTH_URL, 30000); // wake the server too, result ignored
  const delays = [0, 3000, 5000, 8000, 12000, 15000, 20000];
  for (const delay of delays) {
    if (delay) await sleep(delay);
    if (await ping(ENGINE_HEALTH_URL, 25000)) return true;
  }
  return false;
}

export async function fetchDecision(payload, signal) {
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function fetchHealth(signal) {
  const res = await fetch(HEALTH_URL, { signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}
