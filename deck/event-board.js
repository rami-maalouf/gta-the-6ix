import { place } from "./location.js";
import * as T from "./three.js";
import { canvasMap } from "./surfaces.js";
import { metres } from "./routes.js";
import { clock } from "./sprint.js";
import { disciplines, eventColor } from "./events.js";
import { drivers } from "./rivals.js";
import { tiers, tierNames } from "./rival-drivers.js";

const flag = '<path d="M4 21V4m0 1c5-5 10 4 16 0v10c-6 4-11-5-16 0M9 4v10m6-8v10M4 10c5-5 10 4 16 0"/>';
const symbols = {
  place: '<path d="M19 10c0 5-7 12-7 12S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  race: flag,
  delivery:
    '<path d="M3 7h11v10H3m11-7h4l3 4v3h-7M1 10h6m-5 3h3"/><circle cx="7" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>',
  fragile: '<path d="M3 7l9-5 9 5v10l-9 5-9-5ZM3 7l9 5 9-5M12 12v10M7 5l10 5"/>',
  speed: '<path d="M3 18a10 10 0 1 1 18 0M12 15l5-7M6 13h1m5-6v1m5 5h1"/><circle cx="12" cy="15" r="2"/>',
  drift: '<path d="M3 20C2 11 23 14 10 3m0 18c-1-5 20-8 7-18" stroke-dasharray="5 3"/>',
  shuttle: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-9 16-9 16 0"/>',
};
const icon = (path) =>
  '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
  path +
  "</svg>";
const star = icon('<path d="m12 1 3.2 7 7.6.9-5.6 5.3 1.5 7.6-6.7-3.9-6.7 3.9 1.5-7.6-5.6-5.3 7.6-.9z"/>');
const medal = (n) =>
  '<span class="medal" aria-label="' +
  n +
  ' stars">' +
  [1, 2, 3].map((i) => '<i class="' + (i <= n ? "earned" : "") + '">' + star + "</i>").join("") +
  "</span>";
const ord = ["", "1st", "2nd", "3rd", "4th"];

function marker(scene) {
  const texture = canvasMap(128, 128, (ctx) => {
    ctx.fillStyle = "#fff";
    for (let y = 0; y < 4; y++)
      for (let x = 0; x < 6; x++) if ((x + y) % 2 === 0) ctx.fillRect(x * 20 + 4, y * 20 + 12, 20, 20);
    ctx.beginPath();
    ctx.moveTo(39, 100);
    ctx.lineTo(89, 100);
    ctx.lineTo(64, 124);
    ctx.fill();
  });
  texture.flipY = true;
  const group = new T.Object3D();
  const sign = new T.Mesh(
    new T.PlaneGeometry(2.4, 2.4),
    new T.MeshBasicMaterial({
      map: texture,
      transparent: true,
      side: T.DoubleSide,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  const ring = new T.Mesh(
    new T.PlaneGeometry(9, 9).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({
      map: canvasMap(256, 256, (ctx) => {
        ctx.beginPath();
        ctx.arc(128, 128, 113, 0, Math.PI * 2);
        ctx.strokeStyle = "white";
        ctx.lineWidth = 5;
        ctx.stroke();
        ctx.fillStyle = "#ffffff30";
        ctx.fill();
      }),
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  ring.position.y = 0.064;
  group.add(sign, ring);
  scene.add(group);
  group.visible = false;
  return (course, pose, now) => {
    group.visible = !!course;
    if (!course) return;
    group.position.set(course.grid.x, 0, course.grid.z);
    sign.position.y = 3.6 + 0.18 * Math.sin(now * 0.0026);
    sign.rotation.y = Math.atan2(pose.x - course.grid.x, pose.z - course.grid.z);
    sign.material.color.set(eventColor(course));
    ring.material.color.copy(sign.material.color);
  };
}
export function eventBoard(root, scene, state, profile, controls) {
  const { events } = state;
  const beacon = marker(scene);
  const ui = document.createElement("div");
  ui.className = "city-series";
  ui.innerHTML = `
 <aside class="series-panel" aria-label="City events" hidden>
   <header><div><small>${place.city.toUpperCase()}</small><h2>City events</h2></div><button type="button" class="series-close" aria-label="Close map">×</button></header>
   <div class="career-line"><b></b><span></span></div><div class="career-track"><i></i></div>
   <div class="series-list"><nav><button type="button">All</button><button type="button">Races</button><button type="button">Jobs</button>${place.sights ? '<button type="button">Places</button>' : ""}</nav><div class="event-rows"></div></div>
   <div class="series-detail" hidden></div>
 </aside>
 <button type="button" class="at-grid" hidden></button>
 <div class="lights-out" hidden></div>
 <section class="standings" hidden></section>
 <section class="event-result" role="status" hidden></section>`;
  root.append(ui);
  const el = (s) => ui.querySelector(s);
  const panel = el(".series-panel"),
    list = el(".series-list"),
    detail = el(".series-detail"),
    rows = el(".event-rows"),
    prompt = el(".at-grid"),
    lights = el(".lights-out"),
    order = el(".standings"),
    result = el(".event-result");
  let filter = 0,
    near = null,
    shown = null,
    lastOrder = "",
    number = null;
  // the rival tier the player picked for each race, starting from the course's label.
  const chosen = new Map();
  const tierOf = (c) => chosen.get(c.id) ?? (tiers[c.difficulty] ? c.difficulty : "club");
  const facts = (c) =>
    metres(c.route.length) +
    " · " +
    c.route.gates.length +
    " gates · " +
    (c.type === "race"
      ? tiers[tierOf(c)].name.toUpperCase()
      : c.limit
        ? c.limit + " s"
        : c.target + (c.type === "speed" ? " km/h" : " s"));
  const eventNum = (c) => String(events.indexOf(c) + 1).padStart(2, "0");
  function card(c) {
    const record = profile.results.get(c.id);
    return `<button type="button" data-event="${c.id}" style="--ink:${eventColor(c)}">
  <span class="pin-num">${eventNum(c)}</span>
  <span class="entry-name"><strong>${c.name}</strong><small>${disciplines[c.type]} · ${metres(c.route.length)}</small></span>
  ${profile.locked(c) ? '<b class="lock">' + c.unlock + " ★</b>" : record ? medal(record.stars) : icon(symbols[c.type])}</button>`;
  }
  function preview(c) {
    state.selected = c;
    controls.schedule();
  }
  function showPlace(site) {
    state.sight = site;
    controls.schedule();
    detail.hidden = false;
    list.hidden = true;
    detail.style.setProperty("--ink", "#ffcf79");
    detail.innerHTML = `
      <div class="detail-copy"><button type="button" class="all-events">‹ All places</button>
      <div class="event-tag">${icon(symbols.place)} ${site.subtitle}</div>
      <h2>${site.title}</h2>
      <p>${site.description ?? (site.walk ? "Explore on foot with your car parked nearby, or start on the street." : "Start in the car on a nearby street.")} Set GPS to drive there from your current location.</p></div>
      <div class="detail-actions place-actions">
      ${site.walk ? '<button type="button" class="play-event walk-here">On foot</button>' : ""}
      <button type="button" class="drive-here ${site.walk ? "" : "play-event"}">Drive here</button>
      <button type="button" class="route-event">Set GPS</button></div>`;
    el(".all-events").onclick = () => {
      state.sight = null;
      controls.schedule();
      detail.hidden = true;
      list.hidden = false;
      rows.querySelector(`[data-place="${site.id}"]`).focus();
    };
    for (const button of detail.querySelectorAll(".walk-here, .drive-here")) {
      button.onclick = () => {
        controls.map(false);
        controls.navigate(null, "");
        controls.visit(site, button.classList.contains("walk-here"));
      };
    }
    el(".route-event").onclick = () => {
      controls.map(false);
      controls.navigate([site.road.x, site.road.z], site.title);
    };
    el(".play-event").focus();
  }
  function select(c) {
    state.sight = null;
    const places = !c && filter === 3;
    el("header h2").textContent = places ? "Places" : "City events";
    el(".career-line").hidden = el(".career-track").hidden = places;
    preview(c);
    detail.hidden = !c;
    list.hidden = !!c;
    if (!c) {
      rows.scrollTop = 0;
      [...el("nav").children].forEach((b, i) => b.setAttribute("aria-pressed", String(i === filter)));
      if (places) {
        state.pins = [];
        rows.innerHTML = place.sights.map((site) => `
          <button type="button" data-place="${site.id}" style="--ink:#ffcf79">
          <span class="pin-num">${icon(symbols.place)}</span>
          <span class="entry-name"><strong>${site.title}</strong><small>${site.subtitle}</small></span>
          <span aria-hidden="true">›</span></button>`).join("");
        for (const [i, button] of Array.from(rows.children).entries())
          button.onclick = () => showPlace(place.sights[i]);
        return;
      }
      const courses = events.filter((e) => !filter || (e.type === "race") === (filter === 1));
      state.pins = courses;
      rows.innerHTML = courses.map(card).join("");
      for (const [i, b] of Array.from(rows.children).entries()) {
        b.onclick = () => select(courses[i]);
        b.onpointerenter = (e) => {
          if (e.pointerType === "mouse") preview(courses[i]);
        };
        b.onpointerleave = () => {
          if (detail.hidden) preview(null);
        };
      }
      return;
    }
    const locked = profile.locked(c),
      record = profile.results.get(c.id),
      race = c.type === "race";
    detail.style.setProperty("--ink", eventColor(c));
    detail.innerHTML = `
   <div class="detail-copy"><button type="button" class="all-events">‹ All events</button>
   <div class="event-tag">${icon(symbols[c.type])} ${disciplines[c.type]} · ${c.district}</div>
   <h2>${c.name}</h2>
   <div class="facts">${facts(c)}</div>
   <p>${c.brief}</p>
   ${race ? '<div class="tiers" role="radiogroup" aria-label="Rival difficulty">' + tierNames.map((key) => '<button type="button" role="radio" data-tier="' + key + '" aria-checked="' + (key === tierOf(c)) + '">' + tiers[key].name + "</button>").join("") + "</div>" : ""}
   ${race ? '<div class="lineup">' + drivers.map((d) => '<div><i style="background:' + d.color + '"></i><b>' + d.name + "</b><span>" + d.style + "</span></div>").join("") + "</div>" : ""}
   ${record ? '<div class="prior">' + medal(record.stars) + " Best · " + (record.tier && tiers[record.tier] ? tiers[record.tier].name + " · " : "") + clock(record.ticks) + "</div>" : ""}
   </div><div class="detail-actions"><button type="button" class="play-event" ${locked ? "disabled" : ""}>${locked ? "Earn " + (c.unlock - profile.stars()) + " more stars" : race ? "Race now" : "Start job"}</button>
   <button type="button" class="route-event">Set GPS</button></div>`;
    el(".all-events").onclick = () => {
      filter = 0;
      select(null);
    };
    for (const button of detail.querySelectorAll("[data-tier]")) {
      button.onclick = () => {
        chosen.set(c.id, button.dataset.tier);
        for (const other of detail.querySelectorAll("[data-tier]"))
          other.setAttribute("aria-checked", String(other === button));
        el(".facts").textContent = facts(c);
      };
    }
    el(".play-event").onclick = () => controls.launch(c, tierOf(c));
    el(".route-event").onclick = () => {
      controls.map(false);
      controls.navigate(c.route.at(0), c.name);
    };
    el(".detail-copy").scrollTop = 0;
  }
  for (const [index, button] of Array.from(el("nav").children).entries())
    button.onclick = () => {
      filter = index;
      select(null);
    };
  el(".series-close").onclick = () => controls.map(false);
  function map(open, course) {
    panel.hidden = !open;
    const stars = profile.stars();
    el(".career-line b").textContent = stars + " / " + events.length * 3 + " stars";
    el(".career-line span").textContent = profile.results.size + " of " + events.length + " finished";
    el(".career-track i").style.width = (stars * 100) / (events.length * 3) + "%";
    state.pins = events;
    if (open) {
      filter = 0;
      select(course || null);
    } else {
      state.sight = null;
      preview(null);
    }
  }
  function explore(c) {
    controls.map(true, c);
  }
  prompt.onclick = () => explore(near);
  function approach(pose, now, hide) {
    let match = null,
      best = 140;
    if (!hide && !pose.walking) {
      for (const c of events) {
        const dist = Math.hypot(c.grid.x - pose.x, c.grid.z - pose.z);
        if (dist < best) {
          best = dist;
          match = c;
        }
      }
    }
    beacon(best > 12 ? match : null, pose, now);
    const show = best <= 28 && Math.abs(pose.speed) < 8 ? match : null;
    if (near !== show) {
      near = show;
      prompt.hidden = !near;
      if (near) {
        prompt.style.setProperty("--ink", eventColor(near));
        prompt.innerHTML =
          icon(symbols[near.type]) +
          "<span><small>" +
          disciplines[near.type] +
          "</small><strong>" +
          near.name +
          "</strong></span><b>Enter</b>";
      }
    }
  }
  function reset() {
    result.hidden = lights.hidden = order.hidden = true;
    number = null;
    lastOrder = "";
    shown = null;
    beacon(null);
    prompt.hidden = true;
    near = null;
  }
  function show(run, field) {
    const { course: c, phase, elapsed, count } = run;
    const go = phase === "racing" && elapsed < 39;
    const n = phase === "ready" ? count : go ? 0 : null;
    if (n !== number) {
      number = n;
      lights.hidden = n === null;
      if (n !== null) {
        lights.textContent = n || "GO";
        lights.dataset.start = String(n === 0);
        lights.animate(
          [{ transform: "translate(-50%,-50%) scale(1.3)" }, { transform: "translate(-50%,-50%) scale(1)" }],
          { duration: 210, easing: "ease-out" },
        );
        controls.countdown(n === 0);
      }
    }
    order.hidden = !field || phase === "complete";
    if (!order.hidden) {
      const places = [...field.rivals, { name: "You", place: field.place, color: "#fff" }].sort(
        (a, b) => a.place - b.place,
      );
      const key = places.map((p) => p.name).join();
      if (lastOrder !== key) {
        lastOrder = key;
        order.innerHTML = places
          .map(
            (p) =>
              '<div class="' +
              (p.name === "You" ? "player-row" : "") +
              '"><b>' +
              p.place +
              '</b><i style="background:' +
              p.color +
              '"></i>' +
              p.name +
              "</div>",
          )
          .join("");
      }
    }
    if (phase === "complete" && shown !== run) {
      shown = run;
      run.result(field?.place);
      const before = profile.stars(),
        earned = profile.save(run);
      const final = events.find((e) => e.unlock);
      const opened = before < final.unlock && !profile.locked(final);
      result.hidden = false;
      result.innerHTML = `<small>${c.name} · ${run.tier ? tiers[run.tier].name + " · " : ""}${clock(elapsed)}</small>
      <h2>${run.reason || (field ? ord[field.place] + " place" : c.success || "Job complete")}</h2>
      ${medal(run.stars)}
      <p>${opened ? "The City Final unlocked" : run.reason ? c.brief : (earned ? "+" + earned + (earned === 1 ? " star · " : " stars · ") : "") + profile.stars() + " / " + events.length * 3 + " career stars"}</p>
      <div><button type="button" class="again">Retry</button><button type="button" class="next-event">City events</button><button type="button" class="leave-event">Drive</button></div>
      <button type="button" class="watch-run"><svg aria-hidden="true" viewBox="0 0 12 12"><path d="M2 1v10l9-5z"/></svg>Watch replay</button>`;
      el(".watch-run").onclick = controls.watch;
      el(".again").onclick = () => controls.launch(c, run.tier);
      el(".next-event").onclick = () => explore(opened ? final : null);
      el(".leave-event").onclick = () => controls.navigate(null, "");
    }
  }
  return {
    map,
    select,
    show,
    approach,
    reset,
    approachKey() {
      if (near && panel.hidden) {
        explore(near);
        return true;
      }
      return false;
    },
    hideMarker() {
      beacon(null);
      prompt.hidden = true;
      near = null;
    },
  };
}

export function objective(run, field, along, controls) {
  const c = run.course;
  if (run.phase === "grid") return "Setting the grid";
  if (run.phase === "ready") {
    if (c.pickup) return "First stop · " + c.pickup;
    const gas = controls === "phone" ? "Gas" : controls === "pad" ? "RT / R2" : "W";
    return "Hold " + gas + " to launch";
  }
  const passed = run.passed + " / " + c.route.gates.length;
  if (field)
    return (
      (c.laps > 1
        ? "Lap " +
          Math.min(c.laps, 1 + Math.floor((along * c.laps) / c.route.length)) +
          " / " +
          c.laps +
          " · "
        : "") +
      passed +
      " gates"
    );
  if (run.stop) {
    if (c.dropoff && run.passed === c.route.gates.length - 1) return "Stop at " + c.dropoff;
    return c.pickup ? "Stop at " + c.pickup : "Stop inside the gate";
  }
  if (c.pickup && !run.passed) return "Pick up at " + c.pickup;
  switch (c.type) {
    case "speed":
      return "Peak " + run.speed + " / " + c.target + " km/h";
    case "drift":
      return "Drift " + (Math.floor(run.slide * 10) / 10).toFixed(1) + " / " + c.target + " s";
    case "fragile":
      return "Cargo " + run.cargo + "% · " + passed + " gates";
    case "shuttle":
      return (c.stops.includes(c.route.gates[run.passed]) ? "Pickup ahead · " : "") + passed + " gates";
    default:
      return passed + " gates · " + (c.objective ?? "Ferry departure");
  }
}
