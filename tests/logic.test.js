import { test } from "node:test";
import assert from "node:assert/strict";
import {
  accuracy, hitsPerSecond, computeScore, gradeFor,
  average, bestKey, recordBest, formatMs, clamp,
} from "../js/logic.js";

test("accuracy handles no shots and clean rounds", () => {
  assert.equal(accuracy(0, 0), 100);
  assert.equal(accuracy(10, 0), 100);
  assert.equal(accuracy(9, 1), 90);
  assert.equal(accuracy(0, 5), 0);
});

test("hitsPerSecond guards against zero elapsed time", () => {
  assert.equal(hitsPerSecond(10, 0), 0);
  assert.equal(hitsPerSecond(30, 30000), 1);
  assert.equal(hitsPerSecond(43, 30000), 1.43);
});

test("score rewards accuracy over spraying", () => {
  const clean = computeScore({ mode: "gridshot", hits: 30, misses: 0, bestStreak: 10 });
  const spray = computeScore({ mode: "gridshot", hits: 30, misses: 30, bestStreak: 3 });
  assert.ok(clean > spray);
  assert.equal(clean, 3000 + 150); // base + streak bonus past 4
});

test("precision pays more per hit than gridshot", () => {
  const args = { hits: 10, misses: 0, bestStreak: 0 };
  assert.ok(computeScore({ mode: "precision", ...args }) >
            computeScore({ mode: "gridshot", ...args }));
});

test("unknown mode falls back instead of crashing", () => {
  assert.equal(computeScore({ mode: "nope", hits: 1, misses: 0, bestStreak: 0 }), 100);
});

test("grades scale with round length", () => {
  assert.equal(gradeFor(3000, 30), "S");
  assert.equal(gradeFor(3000, 60), "B");
  assert.equal(gradeFor(0, 30), "E");
});

test("recordBest only replaces a beaten score and does not mutate", () => {
  const bests = { "gridshot:30:56": 1000 };
  const beaten = recordBest(bests, "gridshot:30:56", 1200);
  assert.equal(beaten.isRecord, true);
  assert.equal(beaten.previous, 1000);
  assert.equal(bests["gridshot:30:56"], 1000); // input untouched
  const held = recordBest(bests, "gridshot:30:56", 900);
  assert.equal(held.isRecord, false);
  const first = recordBest({}, bestKey("reflex", 15, 40), 500);
  assert.equal(first.isRecord, true);
  assert.equal(first.previous, 0);
});

test("average and formatMs handle empty reaction lists", () => {
  assert.equal(average([]), null);
  assert.equal(average([200, 300, 400]), 300);
  assert.equal(formatMs(null), "—");
  assert.equal(formatMs(248), "248 ms");
});

test("clamp keeps values inside the arena", () => {
  assert.equal(clamp(5, 30, 100), 30);
  assert.equal(clamp(500, 30, 100), 100);
  assert.equal(clamp(50, 30, 100), 50);
});
