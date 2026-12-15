import { place } from "./location.js";
import { tierNames } from "./rival-drivers.js";

function sightseeing(...ids) {
  return ids.map((id) => {
    const { x, z } = place.sights.find((site) => site.id === id).road;
    return [x, z];
  });
}
// ordered control points on the downtown street graph. race grids face the first gate.
const entries = place.entries ?? [
  {
    id: "bremner",
    name: "Bremner Breakaway",
    district: "CityPlace",
    difficulty: "rookie",
    brief:
      "Pass three rivals around Rogers Centre. Brake for Lower Simcoe, then sprint up Yonge to the Eaton Centre.",
    points: [
      [10, -43],
      place.destination,
    ],
  },
  {
    id: "queen",
    name: "Queen East Dash",
    district: "Moss Park",
    difficulty: "rookie",
    brief: "Beat three drivers to Church Street. Get a clean launch and keep the inside line.",
    points: [
      [-1650, -2163],
      [-1385, -1269],
    ],
  },
  {
    id: "west",
    name: "West End Shuffle",
    district: "King West",
    difficulty: "rookie",
    brief: "Cut up Bathurst, sweep east on Queen and brake early for the last turn onto John.",
    points: [
      [-200, 1470],
      [-357, 898],
      [-722, 1004],
      [-1018, -35],
      [-655, -144],
      [-364, -231],
    ],
  },
  {
    id: "port",
    name: "Waterfront Rush",
    district: "Harbourfront",
    difficulty: "club",
    brief: "Stretch your lead along the lake. Leave enough road to take the sharp left onto King.",
    points: [
      [162, -551],
      [-636, -2382],
      [-1336, -2278],
      [-1084, -1580],
    ],
  },
  {
    id: "garden",
    name: "Garden Circuit",
    district: "Cabbagetown",
    difficulty: "club",
    laps: 2,
    brief: "Two laps of a four-corner circuit. Use the first lap to learn where to pass.",
    points: [
      [-2312, -1720],
      [-2570, -1904],
      [-2550, -1640],
      [-2333, -1538],
      [-2312, -1720],
    ],
  },
  {
    id: "north",
    name: "Bloor to College",
    district: "The Annex",
    difficulty: "pro",
    brief: "Two long straights split by the Bathurst descent. Protect your exit speed.",
    points: [
      [-3070, 377],
      [-2714, 1585],
      [-1751, 1303],
      [-2199, -338],
    ],
  },
  {
    id: "crown",
    name: "The City Final",
    district: "Yorkville",
    difficulty: "pro",
    unlock: 8,
    brief: "Take on the full field from Bloor to the ballpark. Ten turns and one shot at the crown.",
    points: [
      [-3223, -166],
      [-2692, -560],
      [-3051, -1769],
      [-1656, -2180],
      [-1445, -1472],
      [-973, -1616],
      [-451, -526],
      [-303, -22],
      [-104, 30],
    ],
  },
  {
    id: "lastboat",
    name: "Last Ferry",
    district: "Bremner",
    type: "delivery",
    limit: 92,
    brief:
      "A passenger has one ferry left. Follow the checkpoints to Bay and Queens Quay before boarding ends.",
    points: [
      [21, -268],
      [-23, -306],
      [199, -395],
      [-53, -1180],
    ],
  },
  {
    id: "gallery",
    name: "Handle with Care",
    district: "Discovery District",
    type: "fragile",
    limit: 170,
    brief:
      "Deliver a sculpture to the museum district. Impacts damage the crate. Keep it intact and beat the clock.",
    points: [
      [-1760, 103],
      [-2124, -75],
      [-3110, 210],
      [-2980, 668],
    ],
  },
  {
    id: "dundas",
    name: "Dundas Speed Run",
    district: "Chinatown",
    type: "speed",
    target: 135,
    brief:
      "Pass all checkpoints and reach 135 km/h on the way to Yonge. Earn extra stars at 155 and 175 km/h. Try dry roads for top speed.",
    points: [
      [-1140, 1674],
      [-1736, -854],
    ],
  },
  {
    id: "slide",
    name: "Garden of Slides",
    district: "Garden District",
    type: "drift",
    target: 2,
    brief:
      "Bank two seconds of controlled slides through the gates. Tap Space into a corner and countersteer. Scrapes don't count.",
    points: [
      [-2095, -820],
      [-2192, -1260],
      [-1817, -1367],
      [-1755, -1158],
      [-2129, -1047],
    ],
  },
  {
    id: "express",
    name: "Market Express",
    district: "Distillery District",
    type: "fragile",
    limit: 132,
    brief:
      "A market vendor needs a cake delivered along Front Street. Keep the cargo intact. Smooth corners earn more stars.",
    points: [
      [-1440, -2540],
      [-1206, -2319],
      [-973, -1616],
      [-880, -1422],
    ],
  },
  {
    id: "pickup",
    name: "The Night Shift",
    district: "Church & Wellesley",
    type: "shuttle",
    limit: 185,
    brief:
      "Pick up the night crew. Come to a full stop at both marked pickups, then reach Queen before time runs out.",
    points: [
      [-3413, -975],
      [-2778, -852],
      [-2352, -980],
      [-1385, -1269],
    ],
  },
  {
    id: "bitondos",
    name: "Bitondo’s Pizza Run",
    district: "Little Italy",
    type: "delivery",
    limit: 210,
    pickup: place.pizzeria.title,
    dropoff: place.destinationName,
    objective: "Pizza on board",
    success: "Pizza delivered",
    brief:
      "Stop at 11 Clinton Street for two hot pies. Turn right on College and get them to the Eaton Centre. Brake inside the last gate to deliver.",
    points: [
      [-1463.84, 1757.43],
      [place.pizzeria.x, place.pizzeria.z],
      place.destination,
    ],
  },
  {
    id: "campus",
    name: "Campus Shuttle",
    district: "University of Toronto",
    type: "shuttle",
    limit: 240,
    brief: "Leave St. George Street for TMU. Stop on Yonge at the Student Learning Centre, pick up the Kerr Hall crew on Church, then drop everyone at Allan Gardens.",
    dropoff: "Allan Gardens",
    success: "Class trip complete",
    points: sightseeing("uoft", "tmu", "lake-devo", "allan-gardens"),
  },
  {
    id: "boardwalk",
    name: "Beach to Berczy",
    district: "HTO Park",
    type: "shuttle",
    limit: 165,
    brief: "Head east from HTO Park. Stop at Harbourfront Centre to collect the dog walkers, then bring them to Berczy Park on Wellington.",
    dropoff: "Berczy Park",
    success: "Walkers delivered",
    points: sightseeing("hto", "harbourfront", "berczy"),
  },
];

export function cityEvents(directions, catalog = entries) {
  return catalog.map((entry) => {
    const { points, laps = 1 } = entry;
    const route = directions(...(laps === 2 ? [...points, ...points.slice(1)] : points));
    if (!route) throw new Error("Disconnected event: " + entry.id);
    const stops = [];
    if (entry.type === "shuttle" || entry.pickup) {
      for (const point of points.slice(1, -1)) {
        const at = route.closest(point).along;
        route.gates = route.gates.filter((gate) => Math.abs(at - gate) > 38);
        stops.push(at);
      }
      route.gates.push(...stops);
      route.gates.sort((a, b) => a - b);
    }
    if (entry.dropoff) stops.push(route.length);
    const [x, z] = route.at(0);
    return {
      ...entry,
      type: entry.type || "race",
      laps,
      route,
      stops,
      grid: { x, z, heading: route.heading(0) },
    };
  });
}

export const disciplines = {
  race: "Street race",
  delivery: "Courier",
  fragile: "Fragile cargo",
  shuttle: "Pickup run",
  speed: "Speed run",
  drift: "Drift run",
};
export const eventColor = ({ type, unlock }) =>
  unlock
    ? "#ffcf6a"
    : type === "race"
      ? "#69f5cf"
      : type === "speed" || type === "drift"
        ? "#f99ac9"
        : "#ffb975";
const key = place.key + "/v1/city-events";
const tierRank = (tier) => tierNames.indexOf(tier) + 1;

export function career(events, storage) {
  const results = new Map();
  try {
    storage ??= globalThis.localStorage;
    const records = JSON.parse(storage.getItem(key));
    for (const { id } of events) {
      const value = records?.[id];
      if (value && [1, 2, 3].includes(value.stars) && Number.isSafeInteger(value.ticks) && value.ticks > 0)
        results.set(id, value);
    }
  } catch {
    /* no persistent storage */
  }
  const stars = () => Array.from(results.values()).reduce((sum, r) => sum + r.stars, 0);
  const locked = (c) => stars() < (c.unlock || 0);
  // more stars win, then a harder rival tier, then a faster time within that tier.
  function save({ course, stars, elapsed, tier }) {
    const old = results.get(course.id);
    const rank = tierRank(tier),
      oldRank = tierRank(old?.tier);
    if (
      !stars ||
      !elapsed ||
      (old &&
        (old.stars > stars ||
          (old.stars === stars && (oldRank > rank || (oldRank === rank && old.ticks <= elapsed)))))
    )
      return 0;
    results.set(course.id, { stars, ticks: elapsed, ...(tier ? { tier } : {}) });
    try {
      storage.setItem(key, JSON.stringify(Object.fromEntries(results)));
    } catch {
      /* session progress still works */
    }
    return stars - (old?.stars || 0);
  }
  return { results, stars, locked, save };
}

function rating(run, place) {
  const { course, elapsed, speed, slide, cargo } = run;
  switch (course.type) {
    case "race":
      return place === 1 ? 3 : place === 2 ? 2 : 1;
    case "speed":
      return +(speed >= course.target) + +(speed >= 155) + +(speed >= 175);
    case "drift":
      return +(slide >= course.target) + +(slide >= 4) + +(slide >= 6);
    case "fragile":
      return cargo > 94 ? 3 : cargo >= 65 ? 2 : 1;
    default:
      return elapsed < course.limit * 60 * 0.7 ? 3 : elapsed < course.limit * 60 * 0.85 ? 2 : 1;
  }
}

// the browser clock also advances while the stopped car has no new pose to publish.
export function eventRun(course, tier) {
  const { route, stops } = course;
  const run = {
    course,
    tier,
    phase: "grid",
    elapsed: 0,
    passed: 0,
    remaining: 0,
    count: 3,
    slide: 0,
    speed: 0,
    cargo: 100,
    stop: false,
    stars: 0,
    reason: "",
    ghost: () => null,
    update,
    result,
  };
  let green,
    previous,
    impact = 0,
    slideTicks = 0;
  function finish(reason = "") {
    run.phase = "complete";
    run.reason = reason;
    run.stop = false;
  }
  function result(place) {
    if (!run.reason) {
      run.stars = rating(run, place);
      if (!run.stars) run.reason = course.type === "speed" ? "Speed target missed" : "Drift target missed";
    }
  }
  function update(pose, now) {
    if (run.phase === "complete") return;
    if (run.phase === "grid") {
      if (Math.hypot(pose.x - course.grid.x, pose.z - course.grid.z) > 0.3 || Math.abs(pose.speed) > 0.15)
        return;
      run.phase = "ready";
      green = now + 3000;
    }
    run.count = Math.ceil((green - now) / 1000);
    if (now < green) return;
    run.phase = "racing";
    run.elapsed = Math.max(0, Math.round((now - green) * 0.06));
    if (course.limit) {
      run.remaining = Math.max(0, course.limit * 60 - run.elapsed);
      if (!run.remaining) return finish("Time ran out");
    }
    const speed = Math.abs(pose.speed);
    run.speed = Math.max(run.speed, Math.floor(3.6 * speed));
    if (course.type === "fragile" && pose.impact > impact + 0.11) {
      run.cargo = Math.max(0, run.cargo - Math.ceil(55 * (pose.impact - impact)));
      if (!run.cargo) return finish("Cargo damaged");
    }
    impact = pose.impact;
    if (course.type === "drift" && previous && pose.slip > 0.32 && speed > 4 && pose.impact < 0.08) {
      const dt = (pose.ticks - previous.ticks) / 60;
      const travel = Math.hypot(pose.x - previous.x, pose.z - previous.z);
      if (
        dt > 0 &&
        dt <= 0.25 &&
        travel > dt * 2 &&
        travel < dt * 70 &&
        route.closest([pose.x, pose.z]).d < 14
      ) {
        slideTicks += pose.ticks - previous.ticks;
        run.slide = slideTicks / 60;
      }
    }
    previous = pose;
    const at = route.gates[run.passed],
      [x, z] = route.at(at);
    const delta = Math.hypot(pose.x - x, pose.z - z);
    const mustStop = stops.includes(at);
    run.stop = mustStop && delta <= 45;
    if (delta > 11 || (mustStop && speed > 0.6)) return;
    run.stop = false;
    if (++run.passed === route.gates.length) finish();
  }
  return run;
}
