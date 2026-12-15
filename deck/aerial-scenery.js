import * as T from "./three.js";
import { mobile } from "./mobile.js";

async function asset(name, signal) {
  const response = await fetch(new URL(name, import.meta.url), { signal });
  if (!response.ok) throw Error(name + " unavailable");
  return response;
}

async function tile(index, signal) {
  const response = await asset(`region-${index}${mobile ? "-mobile" : ""}.webp`, signal);
  const url = URL.createObjectURL(await response.blob());
  const image = new Image();
  try {
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function flightModels() {
  const [{ createAircraft }, { createLiveAir }] = await Promise.all([
    import("./aircraft.js"), import("./live-air.js"),
  ]);
  return { createAircraft, createLiveAir };
}

async function toronto(signal) {
  const json = name => asset(name, signal).then(response => response.json());
  const [airports, data, models, { createAirfield }, { createAirTraffic }] = await Promise.all([
    json("airports.json"), json("region.json"), flightModels(), import("./airfield.js"), import("./air-traffic.js"),
  ]);
  return { region: { ...data, airports }, ...models, createAirfield, createAirTraffic };
}

function loadingDialog(island) {
  const dialog = document.createElement("dialog");
  dialog.className = "aerial-loading";
  dialog.setAttribute("aria-labelledby", "aerial-heading");
  dialog.innerHTML = `
    <h2 id="aerial-heading">${island ? "Crossing to Centre Island" : "Preparing your flight"}</h2>
    <p role="status">Loading ${island ? "the harbour and islands" : "Toronto and both airports"}…</p>
    <progress aria-label="Loading scenery"></progress>
    <footer><button type="button" class="aerial-back">Back to street</button>
    <button type="button" class="aerial-retry" hidden>Try again</button></footer>`;
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}

// all inputs, including a departure link, publish the same flight or island
// state. keep the street scene intact until the entire destination is ready.
export function aerialScenery({ signal, pause, attach, resume, leave, releaseChart }) {
  let region, dialog, request, eviction;
  let returning = false;

  function release() {
    clearTimeout(eviction);
    eviction = null;
    releaseChart();
    // keep the airport layout and hidden meshes for later visits, but drop
    // both gpu copies and the decoded images that back the map.
    for (const map of region.tiles) {
      map.dispose();
      map.image = null;
    }
  }

  function close() {
    request?.abort();
    request = null;
    dialog.close();
    dialog.remove();
    dialog = null;
    pause(false);
  }

  function cancel() {
    returning = true;
    close();
    leave();
  }

  async function load() {
    const attempt = new AbortController();
    request = attempt;
    const message = dialog.querySelector("p");
    const progress = dialog.querySelector("progress");
    const retry = dialog.querySelector(".aerial-retry");
    // dynamic imports and image decoding cannot themselves be aborted.
    const cancelled = new Promise((_, reject) => {
      attempt.signal.onabort = () => reject(attempt.signal.reason);
    });
    const timeout = setTimeout(() => attempt.abort(), 20000);
    try {
      const assets = Promise.all([
        region ? null : toronto(attempt.signal), tile(0, attempt.signal), tile(1, attempt.signal),
      ]);
      const [first, west, east] = await Promise.race([assets, cancelled]);
      attempt.signal.throwIfAborted();
      if (first) {
        first.region.tiles = [new T.CanvasTexture(west), new T.CanvasTexture(east)];
        attach(first);
        region = first.region;
      } else {
        for (const [index, image] of [west, east].entries()) {
          region.tiles[index].image = image;
          region.tiles[index].needsUpdate = true;
        }
      }
    } catch {
      if (request !== attempt) return;
      attempt.abort();
      message.textContent = "The scenery couldn’t load. Check your connection and try again.";
      progress.hidden = true;
      retry.hidden = false;
      retry.focus();
      retry.onclick = () => {
        retry.hidden = true;
        progress.hidden = false;
        message.textContent = "Loading scenery…";
        dialog.querySelector(".aerial-back").focus();
        load();
      };
      return;
    } finally {
      clearTimeout(timeout);
    }
    close();
    resume();
  }

  signal.addEventListener("abort", () => {
    clearTimeout(eviction);
    request?.abort();
    request = null;
    dialog?.remove();
  }, { once: true });

  return (flying, island) => {
    if (!flying && !island) {
      returning = false;
      if (dialog) close();
      // allow quick trips back to the runway without a second decode.
      if (region?.tiles[0].image && !eviction) eviction = setTimeout(release, 15000);
      return true;
    }
    if (returning || dialog) return false;
    if (eviction) {
      clearTimeout(eviction);
      eviction = null;
    }
    if (region?.tiles[0].image) return true;
    pause(true);
    dialog = loadingDialog(island);
    dialog.querySelector(".aerial-back").onclick = cancel;
    dialog.oncancel = event => {
      event.preventDefault();
      cancel();
    };
    load();
    return false;
  };
}
