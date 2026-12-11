import {
  MODES, accuracy, hitsPerSecond, computeScore, gradeFor,
  average, bestKey, recordBest, formatMs, clamp,
} from "./logic.js";

const $ = (id) => document.getElementById(id);
const arena = $("arena"), overlay = $("overlay"), countdownEl = $("countdown");

const BESTS_KEY = "aimdrill:bests";
const HISTORY_KEY = "aimdrill:history";
const SETTINGS_KEY = "aimdrill:settings";
const MAX_HISTORY = 8;

const state = {
  mode: "gridshot",
  duration: 30,
  size: 56,
  sound: true,
  phase: "idle", // idle | countdown | running | paused | done
  hits: 0, misses: 0, streak: 0, bestStreak: 0,
  reactions: [],
  endsAt: 0, remainingMs: 0, startedAt: 0,
  raf: 0, countdownTimer: 0,
  targets: new Map(), // id -> {el, bornAt, expireTimer}
  nextId: 1,
  lastResult: null,
};

/* ---------- storage (all local, nothing leaves the device) ---------- */
function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch { return fallback; } // private mode / corrupt value: just start fresh
}
function writeJSON(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* full or blocked */ }
}
let bests = readJSON(BESTS_KEY, {});
let history = readJSON(HISTORY_KEY, []);

/* ---------- tiny hit sound, no audio files needed ---------- */
let audioCtx = null;
function beep(freq, ms = 55) {
  if (!state.sound) return;
  try {
    audioCtx ??= new (window.AudioContext || window.webkitAudioContext)();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.frequency.value = freq;
    osc.type = "triangle";
    gain.gain.setValueAtTime(0.12, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + ms / 1000);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start(); osc.stop(audioCtx.currentTime + ms / 1000);
  } catch { /* sound is a nicety, never break the game for it */ }
}

/* ---------- settings UI ---------- */
function setSegmented(containerId, attr, value) {
  $(containerId).querySelectorAll(".seg").forEach((btn) => {
    const active = btn.dataset[attr] === String(value);
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-checked", String(active));
  });
}
function applySettings() {
  setSegmented("modePicker", "mode", state.mode);
  setSegmented("durationPicker", "duration", state.duration);
  $("sizeRange").value = state.size;
  $("sizeValue").textContent = `${state.size}px`;
  $("soundToggle").checked = state.sound;
  $("modeBlurb").textContent = MODES[state.mode].blurb;
  updatePbInline();
  if (state.phase === "idle" || state.phase === "done") resetStatsDisplay();
}
function saveSettings() {
  writeJSON(SETTINGS_KEY, { mode: state.mode, duration: state.duration, size: state.size, sound: state.sound });
}
function updatePbInline() {
  const best = bests[bestKey(state.mode, state.duration, state.size)];
  $("pbInline").textContent = best ? best.toLocaleString("en-IN") : "no score yet";
}

$("modePicker").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-mode]");
  if (!btn || state.phase === "running") return;
  state.mode = btn.dataset.mode; applySettings(); saveSettings();
});
$("durationPicker").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-duration]");
  if (!btn || state.phase === "running") return;
  state.duration = Number(btn.dataset.duration); applySettings(); saveSettings();
});
$("sizeRange").addEventListener("input", (e) => {
  state.size = Number(e.target.value);
  $("sizeValue").textContent = `${state.size}px`;
  updatePbInline(); saveSettings();
});
$("soundToggle").addEventListener("change", (e) => { state.sound = e.target.checked; saveSettings(); });

/* ---------- stats display ---------- */
function currentScore() {
  return computeScore({ mode: state.mode, hits: state.hits, misses: state.misses, bestStreak: state.bestStreak });
}
function renderStats(remainingMs) {
  $("statTime").textContent = (Math.max(0, remainingMs) / 1000).toFixed(1);
  $("statScore").textContent = currentScore().toLocaleString("en-IN");
  $("statAcc").textContent = state.hits + state.misses === 0 ? "—" : `${accuracy(state.hits, state.misses)}%`;
  $("statHits").textContent = state.hits;
  $("statStreak").textContent = state.streak;
  const elapsed = state.duration * 1000 - remainingMs;
  $("statHps").textContent = hitsPerSecond(state.hits, elapsed).toFixed(2);
  const pct = clamp((remainingMs / (state.duration * 1000)) * 100, 0, 100);
  const fill = $("timerFill");
  fill.style.width = `${pct}%`;
  fill.classList.toggle("low", remainingMs <= 5000 && state.phase === "running");
}
function resetStatsDisplay() {
  state.hits = state.misses = state.streak = state.bestStreak = 0;
  state.reactions = [];
  renderStats(state.duration * 1000);
}

/* ---------- targets ---------- */
function targetDiameter() {
  // Precision shrinks targets on top of whatever the slider says.
  return state.mode === "precision" ? Math.round(state.size * 0.72) : state.size;
}
function spawnTarget() {
  const rect = arena.getBoundingClientRect();
  const d = targetDiameter();
  const pad = d / 2 + 8;
  let x = pad, y = pad, tries = 0;
  // Try not to stack targets on top of each other; give up after a few
  // attempts rather than loop forever in a tiny arena.
  do {
    x = pad + Math.random() * Math.max(1, rect.width - pad * 2);
    y = pad + Math.random() * Math.max(1, rect.height - pad * 2);
    tries++;
  } while (tries < 12 && [...state.targets.values()].some((t) =>
    Math.hypot(t.x - x, t.y - y) < d * 1.15));

  const id = state.nextId++;
  const el = document.createElement("button");
  el.type = "button";
  el.className = "target" + (MODES[state.mode].expiresMs ? " expiring" : "");
  el.style.width = el.style.height = `${d}px`;
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  el.setAttribute("aria-label", "Target");
  el.dataset.id = id;
  arena.appendChild(el);

  const entry = { el, x, y, bornAt: performance.now(), expireTimer: 0 };
  if (MODES[state.mode].expiresMs) {
    entry.expireTimer = setTimeout(() => expireTarget(id), MODES[state.mode].expiresMs);
  }
  state.targets.set(id, entry);
}
function removeTarget(id) {
  const entry = state.targets.get(id);
  if (!entry) return null;
  clearTimeout(entry.expireTimer);
  entry.el.remove();
  state.targets.delete(id);
  return entry;
}
function expireTarget(id) {
  if (state.phase !== "running") return;
  if (!removeTarget(id)) return;
  // Letting a Precision target fade counts as a miss — that is the drill.
  state.misses++; state.streak = 0;
  beep(180, 70);
  spawnTarget();
  renderStats(state.endsAt - performance.now());
}
function clearTargets() {
  [...state.targets.keys()].forEach(removeTarget);
}
function fillTargets() {
  while (state.targets.size < MODES[state.mode].targets) spawnTarget();
}
function fx(className, x, y, text = "") {
  const el = document.createElement("span");
  el.className = className;
  el.style.left = `${x}px`; el.style.top = `${y}px`;
  el.textContent = text;
  arena.appendChild(el);
  setTimeout(() => el.remove(), 340);
}

/* One pointer handler for the whole arena: target hit or miss, decided
   by what was actually under the pointer. Works for mouse and touch. */
arena.addEventListener("pointerdown", (e) => {
  if (state.phase !== "running") return;
  const rect = arena.getBoundingClientRect();
  const x = e.clientX - rect.left, y = e.clientY - rect.top;
  const targetEl = e.target.closest(".target");
  if (targetEl) {
    const entry = removeTarget(Number(targetEl.dataset.id));
    if (!entry) return;
    state.hits++; state.streak++;
    state.bestStreak = Math.max(state.bestStreak, state.streak);
    state.reactions.push(Math.round(performance.now() - entry.bornAt));
    fx("hit-ring", entry.x, entry.y);
    beep(620 + Math.min(state.streak, 12) * 30);
    spawnTarget();
  } else {
    state.misses++; state.streak = 0;
    fx("miss-mark", x, y, "×");
    beep(160, 60);
  }
  renderStats(state.endsAt - performance.now());
});

/* ---------- round flow ---------- */
function showOverlay(title, sub, btnText) {
  $("overlayTitle").textContent = title;
  $("overlaySub").textContent = sub;
  $("overlayBtn").textContent = btnText;
  overlay.hidden = false;
}
function setControls() {
  const running = state.phase === "running";
  const paused = state.phase === "paused";
  $("startBtn").textContent = running ? "Restart drill" : paused ? "Restart drill" : "Start drill";
  $("pauseBtn").disabled = !(running || paused);
  $("pauseBtn").textContent = paused ? "Resume" : "Pause";
}

function startRound() {
  cancelAnimationFrame(state.raf);
  clearInterval(state.countdownTimer);
  clearTargets();
  resetStatsDisplay();
  state.phase = "countdown";
  overlay.hidden = true;
  setControls();
  let n = 3;
  countdownEl.hidden = false;
  countdownEl.textContent = n;
  beep(440, 70);
  state.countdownTimer = setInterval(() => {
    n--;
    if (n > 0) { countdownEl.textContent = n; beep(440, 70); return; }
    clearInterval(state.countdownTimer);
    countdownEl.hidden = true;
    beginPlay();
  }, 650);
}
function beginPlay() {
  state.phase = "running";
  state.startedAt = performance.now();
  state.endsAt = state.startedAt + state.duration * 1000;
  fillTargets();
  setControls();
  beep(880, 90);
  tick();
}
function tick() {
  if (state.phase !== "running") return;
  const remaining = state.endsAt - performance.now();
  renderStats(remaining);
  if (remaining <= 0) { finishRound(); return; }
  state.raf = requestAnimationFrame(tick);
}
function pauseRound() {
  if (state.phase === "running") {
    state.phase = "paused";
    state.remainingMs = Math.max(0, state.endsAt - performance.now());
    cancelAnimationFrame(state.raf);
    // Freeze expiry timers too, or Precision targets die while paused.
    state.targets.forEach((t) => clearTimeout(t.expireTimer));
    showOverlay("Paused", "Take a breath. The targets are not going anywhere.", "Resume");
  } else if (state.phase === "paused") {
    resumeRound();
  }
  setControls();
}
function resumeRound() {
  state.phase = "running";
  overlay.hidden = true;
  state.endsAt = performance.now() + state.remainingMs;
  if (MODES[state.mode].expiresMs) {
    state.targets.forEach((t, id) => {
      t.bornAt = performance.now();
      t.expireTimer = setTimeout(() => expireTarget(id), MODES[state.mode].expiresMs);
    });
  }
  setControls();
  tick();
}
function resetRound() {
  cancelAnimationFrame(state.raf);
  clearInterval(state.countdownTimer);
  clearTargets();
  countdownEl.hidden = true;
  state.phase = "idle";
  resetStatsDisplay();
  showOverlay("Ready when you are", "Targets appear inside this box. Hit them, do not spray the walls.", "Start drill");
  setControls();
}
function finishRound() {
  state.phase = "done";
  cancelAnimationFrame(state.raf);
  clearTargets();
  renderStats(0);
  beep(880, 120); setTimeout(() => beep(1174, 140), 130);

  const score = currentScore();
  const key = bestKey(state.mode, state.duration, state.size);
  const { bests: nextBests, isRecord, previous } = recordBest(bests, key, score);
  bests = nextBests;
  writeJSON(BESTS_KEY, bests);

  const result = {
    mode: state.mode, duration: state.duration, size: state.size, score,
    hits: state.hits, misses: state.misses,
    acc: accuracy(state.hits, state.misses),
    hps: hitsPerSecond(state.hits, state.duration * 1000),
    bestStreak: state.bestStreak,
    avgReaction: average(state.reactions),
    grade: gradeFor(score, state.duration),
    isRecord, previous,
    best: bests[key],
    at: new Date().toISOString(),
  };
  state.lastResult = result;
  history = [result, ...history].slice(0, MAX_HISTORY);
  writeJSON(HISTORY_KEY, history);
  renderBests(); renderHistory(); updatePbInline();
  showOverlay("Round done", `You scored ${score.toLocaleString("en-IN")}. Run it back or change the drill.`, "Start again");
  setControls();
  showResults(result);
}

/* ---------- results ---------- */
function showResults(r) {
  $("resultsTitle").textContent = `${MODES[r.mode].label} · ${r.duration}s · ${r.size}px targets`;
  $("resultsGrade").textContent = r.grade;
  $("resultsScore").textContent = r.score.toLocaleString("en-IN");
  $("resultsRecord").textContent = r.isRecord
    ? (r.previous ? `New personal best — beat ${r.previous.toLocaleString("en-IN")}` : "First score on the board")
    : "";
  $("rAcc").textContent = `${r.acc}%`;
  $("rHits").textContent = `${r.hits} / ${r.misses}`;
  $("rHps").textContent = r.hps.toFixed(2);
  $("rStreak").textContent = r.bestStreak;
  $("rReaction").textContent = formatMs(r.avgReaction);
  $("rBest").textContent = r.best.toLocaleString("en-IN");
  $("copyNote").textContent = "";
  $("resultsBackdrop").hidden = false;
  $("againBtn").focus();
}
function hideResults() { $("resultsBackdrop").hidden = true; }
$("closeResults").addEventListener("click", hideResults);
$("resultsBackdrop").addEventListener("click", (e) => {
  if (e.target === e.currentTarget) hideResults();
});
$("againBtn").addEventListener("click", () => { hideResults(); startRound(); });
$("copyBtn").addEventListener("click", async () => {
  const r = state.lastResult;
  if (!r) return;
  const text = `aimdrill ${MODES[r.mode].label} ${r.duration}s — score ${r.score} (grade ${r.grade}), ` +
    `${r.acc}% accuracy, ${r.hps.toFixed(2)} hits/sec, best streak ${r.bestStreak}`;
  try {
    await navigator.clipboard.writeText(text);
    $("copyNote").textContent = "Copied. Paste it wherever you brag.";
  } catch {
    $("copyNote").textContent = text; // clipboard blocked: show it to copy by hand
  }
});

/* ---------- bests + history tables ---------- */
function renderBests() {
  const rows = Object.entries(bests)
    .map(([key, score]) => {
      const [mode, duration, size] = key.split(":");
      return { mode, duration: Number(duration), size: Number(size), score };
    })
    .sort((a, b) => b.score - a.score);
  $("bestsBody").innerHTML = rows.length
    ? rows.map((r) => `<tr><td>${MODES[r.mode]?.label ?? r.mode}</td><td>${r.duration}s</td><td>${r.size}px</td><td>${r.score.toLocaleString("en-IN")}</td></tr>`).join("")
    : `<tr><td colspan="4" class="empty-cell">No rounds played yet. Your first score lands here.</td></tr>`;
}
function renderHistory() {
  $("historyList").innerHTML = history.length
    ? history.map((r) => `<li><span class="h-score">${r.score.toLocaleString("en-IN")}</span>
        <span>${MODES[r.mode]?.label ?? r.mode} · ${r.duration}s · grade ${r.grade}</span>
        <span class="h-meta">${r.acc}% accuracy · ${r.hps.toFixed(2)} hits/sec · streak ${r.bestStreak}</span></li>`).join("")
    : `<li class="empty-cell">Nothing here yet — finish a round and it shows up.</li>`;
}
$("clearBests").addEventListener("click", () => {
  bests = {}; history = [];
  writeJSON(BESTS_KEY, bests); writeJSON(HISTORY_KEY, history);
  renderBests(); renderHistory(); updatePbInline();
});

/* ---------- wiring ---------- */
$("startBtn").addEventListener("click", startRound);
$("overlayBtn").addEventListener("click", () => {
  if (state.phase === "paused") resumeRound(); else startRound();
});
$("pauseBtn").addEventListener("click", pauseRound);
$("resetBtn").addEventListener("click", resetRound);
$("heroStart").addEventListener("click", () => {
  document.getElementById("drill").scrollIntoView({ behavior: "smooth" });
  startRound();
});
document.querySelectorAll("[data-start-mode]").forEach((btn) => {
  btn.addEventListener("click", () => {
    if (state.phase === "running") return;
    state.mode = btn.dataset.startMode;
    applySettings(); saveSettings();
    document.getElementById("drill").scrollIntoView({ behavior: "smooth" });
    startRound();
  });
});
document.addEventListener("keydown", (e) => {
  if (e.target.matches("input, textarea, select")) return;
  if (e.code === "Space") {
    e.preventDefault();
    if (state.phase === "running" || state.phase === "paused") pauseRound();
    else if (!$("resultsBackdrop").hidden) { hideResults(); startRound(); }
    else startRound();
  } else if (e.code === "Escape") {
    if (!$("resultsBackdrop").hidden) hideResults();
    else if (state.phase === "running") pauseRound();
  }
});
window.addEventListener("resize", () => {
  // Keep targets inside the arena after a rotate / window resize.
  const rect = arena.getBoundingClientRect();
  state.targets.forEach((t) => {
    t.x = clamp(t.x, 30, Math.max(30, rect.width - 30));
    t.y = clamp(t.y, 30, Math.max(30, rect.height - 30));
    t.el.style.left = `${t.x}px`; t.el.style.top = `${t.y}px`;
  });
});

/* ---------- boot ---------- */
const saved = readJSON(SETTINGS_KEY, null);
if (saved && MODES[saved.mode]) {
  state.mode = saved.mode;
  state.duration = [15, 30, 60].includes(saved.duration) ? saved.duration : 30;
  state.size = clamp(Number(saved.size) || 56, 32, 84);
  state.sound = saved.sound !== false;
}
applySettings();
renderBests();
renderHistory();
setControls();
