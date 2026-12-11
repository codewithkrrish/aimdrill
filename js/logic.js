// Pure scoring helpers for aimdrill. Kept separate from the DOM code so
// the maths can be unit-tested without a browser.

export const MODES = {
  gridshot: {
    label: "Gridshot",
    blurb: "Three targets on screen at all times. Clear them fast, do not spray.",
    targets: 3,
    expiresMs: 0, // targets stay until hit
    points: 100,
  },
  reflex: {
    label: "Reflex",
    blurb: "One target, somewhere unexpected. Your reaction time is the score.",
    targets: 1,
    expiresMs: 0,
    points: 150,
  },
  precision: {
    label: "Precision",
    blurb: "Small targets that fade out if you are slow. Every miss hurts.",
    targets: 2,
    expiresMs: 1600,
    points: 200,
  },
};

export function accuracy(hits, misses) {
  const shots = hits + misses;
  if (shots === 0) return 100;
  return Math.round((hits / shots) * 1000) / 10;
}

export function hitsPerSecond(hits, elapsedMs) {
  if (elapsedMs <= 0) return 0;
  return Math.round((hits / (elapsedMs / 1000)) * 100) / 100;
}

/** Score = base points per hit, scaled by accuracy, plus a streak bonus. */
export function computeScore({ mode, hits, misses, bestStreak }) {
  const base = (MODES[mode]?.points ?? 100) * hits;
  const accFactor = accuracy(hits, misses) / 100;
  const streakBonus = Math.max(0, bestStreak - 4) * 25;
  return Math.round(base * accFactor) + streakBonus;
}

/** Rough grade bands, tuned by feel after playing a lot of 30s rounds. */
export function gradeFor(score, durationSec) {
  const perSecond = score / Math.max(1, durationSec);
  if (perSecond >= 95) return "S";
  if (perSecond >= 70) return "A";
  if (perSecond >= 48) return "B";
  if (perSecond >= 30) return "C";
  if (perSecond >= 15) return "D";
  return "E";
}

export function average(values) {
  if (!values.length) return null;
  return Math.round(values.reduce((a, b) => a + b, 0) / values.length);
}

export function bestKey(mode, durationSec, size) {
  return `${mode}:${durationSec}:${size}`;
}

/** Returns { bests, isRecord } — never mutates the input object. */
export function recordBest(bests, key, score) {
  const previous = bests[key] ?? 0;
  if (score <= previous) return { bests, isRecord: false, previous };
  return { bests: { ...bests, [key]: score }, isRecord: true, previous };
}

export function formatMs(ms) {
  if (ms == null) return "—";
  return `${ms} ms`;
}

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
