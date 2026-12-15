import { place } from "./location.js";

// use the existing controls so the menu and the road always take the same action.
const icons = {
  menu: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  close: "M6 6l12 12M6 18 18 6",
  map: "M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16M15 5v16",
  races: "M4 21V4c6-5 10 5 16 0v10c-6 5-10-5-16 0M4 9c6-5 10 5 16 0M9 3v10m6-8v10",
  garage: "M2 11V7l10-5 10 5v4M4 18v3m16-3v3M3 18v-4l2-2 2-4h10l2 4 2 2v4zM5 12h14M6 15h2m8 0h2",
  fly: "M10 9l1-6q1-2 2 0l1 6 8 5v2l-8-2v4l2 2v2l-4-1-4 1v-2l2-2v-4l-8 2v-2z",
  ski: "M3 12h6l3-4h4l5 3-5 5H7zM10 5h3l1 3M2 20q2-2 5 0t5 0 5 0 5 0",
  ferry: "M5 17l-2-5 9-3 9 3-2 5M6 11V5h12v6M10 5V2h4v3M12 9v8M2 20q2-2 5 0t5 0 5 0 5 0",
  transit: "M5 16V6q0-3 3-3h8q3 0 3 3v10q0 2-2 2H7q-2 0-2-2ZM5 11h14M8 14h1m6 0h1M9 18l-3 4m9-4 3 4M12 3v8",
  car: "M3 20v-7l6-9h12v16zM3 13h18m-6 3h2",
  atlas: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM2 12h20M12 2q-9 10 0 20 9-10 0-20Z",
  weather: "M3 10a7 7 0 1 1 13 3M10 6v4l2 1m-6 3a3 3 0 1 0 0 6h12a3 3 0 0 0-1-6 5 5 0 0 0-9 0z",
  camera: "M3 7h4l2-3h6l2 3h4v13H3zM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z",
  view: "M2 12Q12-3 22 12 12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z",
  radio: "M3 9h18v11H3zM3 9l15-6M6 13h3m-3 3h2M19 14.5a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z",
  controls: "M9 16l-3 3q-5 3-4-4l2-7q1-4 8-2 7-2 8 2l2 7q1 7-4 4l-3-3zM6 11h4m-2-2v4m7-1h.5m2-2H18",
  pause: "M8 5h2v14H8zM15 5h2v14h-2z",
};

function icon(name) {
  return '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="' + icons[name] + '"/></svg>';
}

export function quickMenu(world, view, { signal, focus, change, ready, online, dismissPanels, launch }) {
  const trigger = document.createElement("button");
  trigger.className = "quick-menu";
  trigger.type = "button";
  trigger.title = "Open menu (/)";
  trigger.setAttribute("aria-haspopup", "dialog");
  trigger.innerHTML = icon("menu") + "<span>Menu</span>";
  view.append(trigger);

  const dialog = document.createElement("dialog");
  dialog.className = "city-menu";
  dialog.setAttribute("aria-label", "Game menu");
  dialog.innerHTML = `
    <header>
      <canvas aria-hidden="true" width="440" height="220"></canvas>
      <div><h2></h2><p></p></div>
      <button class="menu-close" type="button" aria-label="Close menu">${icon("close")}</button>
    </header>
    <div class="menu-grid"></div>
    <footer><span></span><span><kbd>/</kbd> Menu <kbd>Esc</kbd> Close</span></footer>`;
  document.body.append(dialog);
  const grid = dialog.querySelector(".menu-grid");
  dialog.querySelector("h2").textContent = place.city;
  dialog.querySelector(".menu-close").onclick = close;

  function showPauseMode() {
    dialog.querySelector("footer span").textContent = online() ? "Paused locally · World stays live" : "Game paused";
  }
  view.addEventListener("drive-solo", showPauseMode, { signal });

  function refresh() {
    const walking = world.dataset.walking === "true";
    dialog.querySelector("p").textContent = view.querySelector(".street").textContent || place.district;
    showPauseMode();
    // take one snapshot per open. the minimap already contains the current route.
    const canvas = dialog.querySelector("canvas");
    const map = view.querySelector(".atlas canvas");
    const context = canvas.getContext("2d");
    canvas.hidden = !context || !map.width || !map.height;
    if (!canvas.hidden) {
      const scale = Math.max(canvas.width / map.width, canvas.height / map.height);
      const width = map.width * scale, height = map.height * scale;
      context.drawImage(map, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
    }
    grid.replaceChildren();
    function item(name, label, selector, key, unavailable) {
      const target = typeof selector === "string" ? world.querySelector(selector) : selector;
      if (!target || (target.hidden && !unavailable)) return;
      const action = document.createElement("button");
      action.type = "button";
      action.dataset.item = name;
      action.innerHTML = icon(name) + "<span></span>";
      action.querySelector("span").textContent = label;
      if (target.hidden) {
        action.disabled = true;
        const hint = document.createElement("small");
        hint.textContent = unavailable;
        action.append(hint);
      } else if (key) {
        const hint = document.createElement("kbd");
        hint.textContent = key;
        action.append(hint);
      }
      action.onclick = () => {
        close();
        if (typeof target === "function") target();
        else target.click();
      };
      grid.append(action);
    }
    item("map", "City map", ".atlas", "M");
    item("races", "Races", ".events", "R");
    const racing = !view.querySelector(".timing").hidden;
    if (!walking) item("garage", "Garage", ".vehicle-choice", "V", racing ? "After race" : "Stop to open");
    item("fly", "Fly", "[data-testid=plane]", "F");
    if (launch && !racing) {
      item("ski", "Jet ski", () => launch("ski"), "U");
      item("ferry", "Island ferry", () => launch("ferry"), "Shift U");
    }
    if (world.dataset.near !== "false") item("car", walking ? "Get in" : "Get out", "[data-testid=interact]", "E");
    if (place.regional) {
      item("atlas", "Atlas", ".journey-open", "O");
      item("transit", "Station", ".metro-near", "B");
    } else if (place.rail && !racing) item("transit", "Transit", ".transit", "B");
    if (!walking) item("radio", "Radio", ".fm-toggle", place.regional ? "Shift O" : "O");
    item("weather", "Time & weather", ".daylight");
    if (!walking) item("camera", "Camera", ".camera", "C");
    item("view", view.querySelector(".look").textContent, ".look", "T");
    item("controls", "Controllers", ".connect-pad", "K");
    item("pause", "Pause & help", ".pause-game", "Esc");
  }

  function open() {
    if (!ready() || document.querySelector("dialog[open]") || !trigger.offsetWidth) return;
    dismissPanels();
    refresh();
    change(true);
    dialog.showModal();
    grid.scrollTop = 0;
    grid.firstElementChild.focus({ preventScroll: true });
  }
  function close() {
    if (!dialog.open) return;
    dialog.close();
    change(false);
    focus();
  }
  trigger.onclick = open;
  trigger.onpointerdown = event => {
    if (event.pointerType === "touch" && !event.isPrimary) {
      event.preventDefault();
      open();
    }
  };
  dialog.oncancel = event => {
    event.preventDefault();
    close();
  };
  dialog.onclick = event => {
    if (event.target === dialog) close();
  };
  dialog.onkeydown = event => {
    if (!event.key.startsWith("Arrow")) return;
    event.preventDefault();
    const items = [...grid.children];
    const columns = getComputedStyle(grid).gridTemplateColumns.split(" ").length;
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowUp: -columns, ArrowDown: columns }[event.key];
    let index = items.indexOf(document.activeElement);
    do index += step; while (items[index]?.disabled);
    items[index]?.focus();
  };
  window.addEventListener("keydown", event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.isComposing) return;
    if (event.key !== "/" && !(dialog.open && event.key === "Escape")) return;
    if (!dialog.open && (!world.contains(event.target) || !trigger.offsetWidth ||
      event.target.closest("input, textarea, select, [contenteditable]"))) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!event.repeat) dialog.open ? close() : open();
  }, { capture: true, signal });
  signal.addEventListener("abort", () => dialog.remove(), { once: true });
}
