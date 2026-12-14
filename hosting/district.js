import { DurableObject } from "cloudflare:workers";
import { Neighborhood, exitRadius } from "./neighborhood.js";
import { DriveBudget } from "./drive-budget.js";
import { finishes } from "../deck/vehicle-options.js";

const size = 1600;
const col = x => Math.floor((x + 1550) / size);
const row = z => Math.floor((z + 500) / size);
const key = (i, j) => "toronto:district:" + i + ":" + j;
export const home = pose => key(col(pose.x), row(pose.z));

// each driver has one viewing district. replicate just enough of each edge
// that two cars on opposite sides see each other before either crosses.
export function coverage(pose) {
  const result = new Set();
  function include(x, z) {
    for (let i = col(x - exitRadius); i <= col(x + exitRadius); i++) {
      for (let j = row(z - exitRadius); j <= row(z + exitRadius); j++) result.add(key(i, j));
    }
  }
  include(pose.x, pose.z);
  if (pose.walking) include(pose.carX, pose.carZ);
  return result;
}

// leases are transient. a socket host renews its entire slice in one call,
// so a cold district rebuilds from live connections without logging journeys.
export class DriveDistrict extends DurableObject {
  grid = new Neighborhood();
  hosts = new Map();
  views = new Map();
  arrivals = new Map();

  exchange(host, drivers) {
    const now = Date.now();
    const current = new Set(drivers.map(d => d.id));
    for (const [key, lease] of this.hosts) {
      if (key !== host && lease.until > now) continue;
      for (const id of lease.ids) {
        if (key === host && current.has(id)) continue;
        this.grid.remove(id);
        this.views.delete(id);
      }
      this.hosts.delete(key);
    }
    if (current.size) this.hosts.set(host, { ids: current, until: now + 2500 });
    for (const driver of drivers) this.grid.put(driver);

    // a crowded intersection sends one copy of each visible pose to this host.
    const peers = new Map();
    const rows = [];
    for (const { id, limit } of drivers) {
      if (!limit) continue;
      const visible = this.grid.nearby(id, this.views.get(id), limit);
      const ids = visible.map(peer => peer.id);
      this.views.set(id, ids);
      rows.push([id, ids]);
      for (const peer of visible) peers.set(peer.id, peer);
    }
    return { rows, peers };
  }

  // only the presence instance stores the citywide usage counters.
  available(usage) {
    this.budget ??= new DriveBudget(this.ctx.storage.sql);
    return this.budget.available(Date.now(), usage);
  }

  // the separate presence instance sees temporary ids and paint only.
  // a reservation covers the short gap before the first population report.
  reserve(id) {
    if (!this.available()) return null;
    const now = Date.now();
    const counts = new Map(finishes.map(([, color]) => [color, 0]));
    for (const [other, entry] of this.arrivals) {
      if (entry.until <= now) this.arrivals.delete(other);
      else counts.set(entry.color, counts.get(entry.color) + 1);
    }
    let best = finishes[0][1];
    for (const [color, count] of counts) if (count < counts.get(best)) best = color;
    this.arrivals.set(id, { color: best, until: now + 10_000 });
    return best;
  }

  population(host, drivers, usage) {
    if (!this.available(usage)) return null;
    const now = Date.now();
    for (const [id, player] of this.arrivals) {
      if (player.host === host || player.until <= now) this.arrivals.delete(id);
    }
    for (const [id, color] of drivers) this.arrivals.set(id, { host, color, until: now + 10_000 });
    return this.arrivals.size;
  }
}
