import { place } from "./location.js";

// A single local unlock, like the garage's Track purchase. Store a flag,
// never a mutable balance that could get out of sync with city stars.
export const ventureReward = 3000;
const key = place.key + ":compute-rush:1";
let earnedHere = false;

export function ventureCredits() {
  try {
    if (localStorage.getItem(key) === "won") return ventureReward;
  } catch {}
  return earnedHere ? ventureReward : 0;
}

export function finishVenture(state) {
  if (!state.done || !state.won || state.reward !== ventureReward || ventureCredits()) return 0;
  earnedHere = true;
  try {
    localStorage.setItem(key, "won");
  } catch {} // If storage is blocked, the award lasts for this session.
  return ventureReward;
}
