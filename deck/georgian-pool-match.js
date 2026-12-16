import { planPoolShot } from "./georgian-pool-aim.js";

// Seconds from the start of the opponent's approach to tip contact.
export const contactTime = 2.3;

// Alternate one shot apiece. Every object ball is worth a point, including
// the eight. A scratch gives the other player the points from that shot.
export function createPoolMatch(pool) {
  const score = [0, 0];
  let phase = "aim",
    age = 0,
    shot = null,
    result = null,
    before = pool.remaining;

  function enter(next) {
    phase = next;
    age = 0;
  }

  function reset() {
    pool.aim(null);
    pool.reset();
    score.fill(0);
    shot = result = null;
    enter("aim");
  }

  function strike(angle, power, next) {
    if (!pool.shoot(angle, power)) return false;
    pool.aim(null);
    before = pool.remaining;
    result = null;
    enter(next);
    return true;
  }

  function shoot(angle, power) {
    return phase === "aim" && strike(angle, power, "rolling");
  }

  function update(dt) {
    if (!(dt > 0) || !Number.isFinite(dt)) return;
    age += dt;
    if (phase === "aim" || phase === "over") return;
    if (phase === "lineup") {
      if (age + 1e-9 < contactTime) return;
      // Only simulate the part of this frame after the cue touches the ball.
      dt = Math.max(0, age - contactTime);
      strike(shot.angle, shot.power, "follow");
      age = dt;
    }
    pool.update(dt);
    if (pool.moving) return;
    if (!result) {
      const player = phase === "rolling" ? 0 : 1;
      result = { player, potted: before - pool.remaining, scratch: pool.scratch };
      score[result.scratch ? 1 - player : player] += result.potted;
    }
    if (phase === "follow" && age < 1.05) return;
    shot = null;
    if (score[0] >= 8 || score[1] >= 8 || !pool.remaining) {
      enter("over");
    } else if (phase === "rolling") {
      // Save the settled cue position for the whole stroke, even after impact.
      shot = { x: pool.cue.x, z: pool.cue.z, ...planPoolShot(pool.balls) };
      enter("lineup");
    } else enter("aim");
  }

  return {
    shoot,
    update,
    reset,
    get phase() {
      return phase;
    },
    get strokeTime() {
      return phase === "lineup" ? age - contactTime : age;
    },
    get age() {
      return age;
    },
    get score() {
      return score;
    },
    get shot() {
      return shot;
    },
    get result() {
      return result;
    },
  };
}
