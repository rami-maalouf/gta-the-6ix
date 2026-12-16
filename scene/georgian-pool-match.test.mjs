import { test, expect } from "bun:test";
import { createPool } from "../deck/georgian-pool.js";
import { contactTime, createPoolMatch } from "../deck/georgian-pool-match.js";

function finishPhase(match, hz = 60) {
  const phase = match.phase;
  for (let i = 0; i < 10 * hz && phase === match.phase; i++) match.update(1 / hz);
  expect(match.phase).not.toBe(phase);
}

test("a settled break gives the opponent one stroke at the saved cue position", () => {
  const pool = createPool();
  const match = createPoolMatch(pool);
  expect(match.shoot(0, 0)).toBe(false);
  expect(match.shoot(0, 0.9)).toBe(true);
  expect(match.shoot(0)).toBe(false);
  expect(match.result).toBeNull();
  finishPhase(match);
  expect(match.phase).toBe("lineup");
  expect(match.result).toEqual({ player: 0, potted: 1, scratch: false });
  expect(match.score).toEqual([1, 0]);
  expect(match.shoot(0)).toBe(false);
  const contact = { ...match.shot };
  match.update(contactTime - 0.01);
  expect(pool.shots).toBe(1);
  expect([pool.cue.x, pool.cue.z]).toEqual([contact.x, contact.z]);
  match.update(0.03);
  expect(match.phase).toBe("follow");
  expect(match.age).toBeCloseTo(0.02, 8);
  expect(pool.shots).toBe(2);
  expect(match.result).toBeNull();
  expect(match.shoot(0)).toBe(false);
  expect(match.shot).toEqual(contact);
  expect(pool.cue.x).not.toBe(contact.x);
  for (let i = 0; i < 60; i++) match.update(1 / 60);
  expect(match.phase).toBe("follow");
  finishPhase(match);
  expect(match.phase).toBe("aim");
  expect(match.shot).toBeNull();
  expect(match.result.player).toBe(1);
  expect(match.score[0] + match.score[1] + pool.remaining).toBe(15);
});

test("scratching on a scoring break transfers the point and re-racking cancels the reply", () => {
  const pool = createPool();
  const match = createPoolMatch(pool);
  match.shoot(0.042, 0.85);
  finishPhase(match);
  expect(match.result).toEqual({ player: 0, potted: 1, scratch: true });
  expect(match.score).toEqual([0, 1]);
  expect(pool.cue.sunk).toBe(false);
  expect(match.shot.x).toBe(pool.cue.x);
  match.reset();
  match.update(contactTime + 1);
  expect(match.phase).toBe("aim");
  expect(match.score).toEqual([0, 0]);
  expect(match.shot).toBeNull();
  expect(match.result).toBeNull();
  expect(pool.shots).toBe(0);
  expect(pool.remaining).toBe(15);
  expect(pool.scratch).toBe(false);
});

test("the first side to eight wins before the rack is empty at both 30 and 120 Hz", () => {
  function play(hz) {
    const pool = createPool();
    const match = createPoolMatch(pool);
    for (let i = 0; i < 30 && match.phase !== "over"; i++) {
      // Break the rack, then play soft shots and let the opponent run up a score.
      expect(match.shoot(i ? 0.1 : 0, i ? 0.1 : 0.9)).toBe(true);
      finishPhase(match, hz);
      if (match.phase === "lineup") {
        finishPhase(match, hz);
        finishPhase(match, hz);
      }
      expect(match.score[0] + match.score[1] + pool.remaining).toBe(15);
    }
    expect(match.phase).toBe("over");
    expect(match.score[1]).toBeGreaterThanOrEqual(8);
    expect(pool.remaining).toBeGreaterThan(0);
    const shots = pool.shots;
    expect(match.shoot(0)).toBe(false);
    match.update(5);
    expect(pool.shots).toBe(shots);
    return { shots, score: match.score, balls: pool.balls.map((b) => [b.x, b.z, b.sunk]) };
  }
  expect(play(30)).toEqual(play(120));
});
