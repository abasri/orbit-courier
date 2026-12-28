// Offline unit tests for runData validation (no network, no Friendbot).
// Run: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseRunData } from "../src/quest-board.mjs";

const quest = { from: "Orbit Station", to: "Crater Market" };
const run = (time, score, stars, hits) =>
  `route:Orbit Station>Crater Market|time:${time}s|score:${score}|stars:${stars}|hits:${hits}`;

test("accepts a realistic finished run (the demo run)", () => {
  assert.deepEqual(parseRunData(run(38, 640, 6, 1), quest), {
    timeSec: 38, score: 640, stars: 6, hits: 1,
  });
});

test("accepts a perfect run at the exact score ceiling", () => {
  // 10 stars*50 + (52-35)*10 time bonus + 3 hearts*100 = 970
  assert.equal(parseRunData(run(35, 970, 10, 0), quest).score, 970);
});

test("rejects an inflated score even when each field looks plausible", () => {
  assert.throws(() => parseRunData(run(38, 1500, 6, 1), quest), /exceeds what the game can award/);
});

test("rejects score below the stars floor", () => {
  assert.throws(() => parseRunData(run(38, 100, 6, 1), quest), /inconsistent with stars/);
});

test("rejects wrong route, bad format, and out-of-range fields", () => {
  assert.throws(
    () => parseRunData("route:Elsewhere>Crater Market|time:38s|score:640|stars:6|hits:1", quest),
    /route does not match/,
  );
  assert.throws(() => parseRunData("delivered", quest), /format invalid/);
  assert.throws(() => parseRunData(run(10, 640, 6, 1), quest), /time out of range/);
  assert.throws(() => parseRunData(run(38, 640, 6, 3), quest), /values out of range/);
  assert.throws(() => parseRunData(run(38, 640, 31, 1), quest), /values out of range/);
});

test("accepts runs at both time boundaries (25s and 60s)", () => {
  // 25s, 0 stars, 2 hits: ceiling 0 + 27*10 + 1*100 + 15 slack = 385
  assert.equal(parseRunData(run(25, 385, 0, 2), quest).timeSec, 25);
  // 60s, 0 stars, 0 hits: ceiling 0 + 0 + 3*100 + 15 slack = 315
  assert.equal(parseRunData(run(60, 300, 0, 0), quest).timeSec, 60);
});

test("rejects times just outside the finished-run window", () => {
  assert.throws(() => parseRunData(run(24, 300, 0, 0), quest), /time out of range/);
  assert.throws(() => parseRunData(run(61, 300, 0, 0), quest), /time out of range/);
});

test("rejects a score one point above the exact ceiling", () => {
  // 35s, 10 stars, 0 hits: ceiling 500 + 170 + 300 + 15 slack = 985
  assert.throws(() => parseRunData(run(35, 986, 10, 0), quest), /exceeds what the game can award/);
});

test("hits lower the ceiling: same score, more hits, rejected", () => {
  // 970 is legal with 0 hits (see ceiling test) but not with 2 hits:
  // ceiling drops to 500 + 170 + 100 + 15 = 785
  assert.throws(() => parseRunData(run(35, 970, 10, 2), quest), /exceeds what the game can award/);
});

test("rejects non-string and tampered-field runData", () => {
  assert.throws(() => parseRunData(undefined, quest), /finished game run is required/);
  assert.throws(() => parseRunData(null, quest), /finished game run is required/);
  assert.throws(
    () => parseRunData("route:Orbit Station>Crater Market|time:38s|score:-5|stars:6|hits:1", quest),
    /format invalid/,
  );
  assert.throws(
    () => parseRunData("route:Orbit Station>Crater Market|time:38s|score:640|stars:6|hits:1|admin:true", quest),
    /format invalid/,
  );
});
