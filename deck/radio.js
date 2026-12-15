import { place } from "./location.js";

const stations = [
  {
    id: "afterhours",
    name: "Afterhours",
    fm: "88.6",
    genre: "House / Synthwave",
    tracks: [
      ["Gardiner Glow", "Lake Effect Club"],
      ["Last Ferry", "Spadina Blue"],
    ],
  },
  {
    id: "junction",
    name: "Junction",
    fm: "94.9",
    genre: "Hip-hop / R&B",
    tracks: [
      ["Westbound Glass", "Palisade North"],
      ["Warm Signal", "Velour Index"],
    ],
  },
  {
    id: "islands",
    name: "Islands",
    fm: "103.5",
    genre: "Funk / Soul",
    tracks: [
      ["Hanlan’s Point", "June Canoe"],
      ["Lanterns on the Lake", "The Wards"],
    ],
  },
  {
    id: "mixtape",
    name: "Mixtape",
    fm: "96.7",
    genre: "Alt R&B / cloud rap",
    tracks: [
      ["Sunroof Tape", "Halo Motel"],
      ["Rearview Lullaby", "Pale Ferris"],
    ],
  },
  {
    id: "boombap",
    name: "Boom Bap",
    fm: "90.3",
    genre: "Boom bap / jazz rap",
    tracks: [
      ["Dufferin Cypher", "Crate Ferry"],
      ["Rewind Mile", "Ossington Tape"],
    ],
  },
  {
    id: "dub",
    name: "Dub Harbour",
    fm: "98.1",
    genre: "Reggae / dub",
    tracks: [
      ["Ferry Dub", "Harbour Selectors"],
      ["Bathurst Riddim", "Lakeshore Dub Crew"],
    ],
  },
  {
    id: "lounge",
    name: "Lakeshore Lounge",
    fm: "92.5",
    genre: "Bossa / lounge",
    tracks: [
      ["Sunday Ferry Bossa", "The Harbourside Trio"],
      ["Canoe Slow", "Mavis Lantern"],
    ],
  },
  {
    id: "club",
    name: "Club Lines",
    fm: "107.1",
    genre: "Techno / electro",
    tracks: [
      ["Union Line Drive", "Roncesvalles Machine"],
      ["Blue Night Platform", "Gerrard Circuit"],
    ],
  },
];

const key = "6ix.audio.v1";

export function audioSettings() {
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(key));
  } catch {}
  const volume = (n, fallback) => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : fallback);
  const station = Math.max(
    0,
    stations.findIndex((s) => s.id === saved?.station),
  );
  return {
    enabled: saved?.enabled !== false,
    radio: saved?.radio !== false,
    music: volume(saved?.music, 0.6),
    effects: volume(saved?.effects, 0.8),
    station,
    track: Math.max(
      0,
      stations[station].tracks.findIndex(([title]) => title === saved?.track),
    ),
    save() {
      const current = stations[this.station];
      try {
        localStorage.setItem(
          key,
          JSON.stringify({ ...this, station: current.id, track: current.tracks[this.track][0] }),
        );
      } catch {}
    },
  };
}

const icon = (path) => `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${path}"/></svg>`;
const cover = `<svg class="fm-art" aria-hidden="true" viewBox="0 0 72 72">
  <circle cx="43" cy="30" r="21" fill="var(--sun)"/>
  <path fill="var(--ink)" d="M0 49V35h8v6h4V30h6v12h5l2-17-3-1v-3l3-1 1-16 1 16 3 1v3l-3 1 2 18h5v-8h5v5h3V29h5v16q10-12 21 0h4v27H0"/>
  <path stroke="var(--sky)" stroke-width="1.4" d="M0 51h72M28 55h27M17 59h8m14 0h20m-28 4h12M9 55h13M57 65h15"/>
</svg>`;

export function createRadio(view, signal, settings, enable, horn) {
  const world = view.parentElement;
  const shortcut = place.regional ? "Shift+O" : "O";
  const root = document.createElement("div");
  root.className = "car-radio";
  root.innerHTML = `
    <button class="fm-toggle" type="button" aria-label="Car radio" title="Car radio (${shortcut})" aria-keyshortcuts="${shortcut}" aria-expanded="false">
      <span class="fm-meter" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>
      <span class="fm-name">Radio</span><span class="fm-title"></span>
    </button>
    <section class="fm-panel" aria-label="Car radio" hidden>
      <header>
        <div class="fm-brand">THE 6IX <b>FM</b></div>
        <button type="button" class="fm-power" title="Radio power" aria-label="Radio power">${icon("M12 3v9m-5-6a8 8 0 1 0 10 0")}</button>
        <button type="button" class="fm-close" aria-label="Close radio" title="Close (Esc)">${icon("M6 6l12 12M18 6 6 18")}</button>
      </header>
      <div class="fm-current">
        ${cover}
        <div aria-live="polite"><div class="fm-status"></div><strong></strong><span></span></div>
        <button type="button" class="fm-skip" aria-label="Next track" title="Next track">${icon("M5 5l11 7-11 7zM19 5v14")}</button>
      </div>
      <div class="fm-stations">${stations.map((s, i) => `<button type="button" data-station="${i}" title="${s.genre}"><b>${s.fm}</b>${s.name}</button>`).join("")}</div>
      ${["music", "effects"].map((name) => `<label>${name === "music" ? "Music" : "Effects"}<input type="range" name="${name}" min="0" max="100" value="${Math.round(settings[name] * 100)}"><span></span></label>`).join("")}
      <footer><span> [ &nbsp; ] &nbsp; Change station</span><button type="button" class="fm-horn" title="Horn (Z)">${icon("M3 10h4l8-5v14l-8-5H3zM19 8q4 4 0 8")} Horn <kbd>Z</kbd></button></footer>
    </section>`;
  const get = (selector) => root.querySelector(selector);
  const toggle = get(".fm-toggle"),
    panel = get(".fm-panel");
  const player = new Audio();
  player.preload = "none";
  root.append(player);
  view.append(root);

  let volume,
    active = false,
    playing = false,
    failure = "",
    pending = false;
  let pauseTimer;
  function render() {
    const station = stations[settings.station];
    const [title, artist] = station.tracks[settings.track];
    root.dataset.station = station.id;
    root.classList.toggle("on-air", active && playing);
    get(".fm-name").textContent = active && playing ? station.fm + " FM" : "Radio";
    get(".fm-title").textContent = active && playing ? title : "";
    get(".fm-status").textContent = !settings.enabled
      ? "Sound muted"
      : !settings.radio
        ? "Radio off"
        : !settings.music
          ? "Music muted"
          : failure || (pending ? "Tuning…" : station.genre);
    get(".fm-current strong").textContent = title;
    get(".fm-current span").textContent = artist;
    get(".fm-power").ariaPressed = String(settings.radio && settings.enabled);
    for (const button of get(".fm-stations").children) {
      button.ariaPressed = String(+button.dataset.station === settings.station);
    }
  }
  function start() {
    if (!active || pending || (!player.paused && !player.ended && !player.error)) return;
    const station = stations[settings.station];
    const url = new URL(`radio/${station.id}-${settings.track + 1}.mp3`, import.meta.url).href;
    if (player.src !== url || player.error) {
      volume.gain.setValueAtTime(0, volume.context.currentTime);
      player.src = url;
    }
    failure = "";
    pending = true;
    render();
    player.play().catch((error) => {
      if (signal.aborted || player.src !== url || error.name === "AbortError") return;
      pending = false;
      playing = false;
      failure = error.name === "NotAllowedError" ? "Tap station to play" : "Unavailable · Try next";
      render();
    });
  }
  function select(station, track) {
    if (station !== settings.station || track !== settings.track) {
      player.pause();
      pending = playing = false;
    }
    Object.assign(settings, { radio: true, station, track });
    enable();
  }
  player.addEventListener(
    "playing",
    () => {
      playing = true;
      pending = false;
      if (active) volume.gain.setTargetAtTime(0.85 * settings.music ** 2, volume.context.currentTime, 0.045);
      render();
    },
    { signal },
  );
  player.addEventListener(
    "pause",
    () => {
      if (player.paused) {
        playing = pending = false;
        render();
      }
    },
    { signal },
  );
  player.addEventListener(
    "error",
    () => {
      if (player.error) {
        failure = "Unavailable · Try next";
        playing = pending = false;
        render();
      }
    },
    { signal },
  );
  player.addEventListener(
    "ended",
    () => {
      if (active) nextTrack();
    },
    { signal },
  );
  function nextTrack() {
    select(settings.station, (settings.track + 1) % stations[settings.station].tracks.length);
  }
  function tune(index) {
    select(index, index === settings.station ? settings.track : 0);
  }
  function open(value) {
    panel.hidden = !value;
    toggle.ariaExpanded = String(value);
    if (value && settings.enabled && !playing) enable();
    world.focus({ preventScroll: true });
  }
  function cycle(direction) {
    tune((settings.station + direction + stations.length) % stations.length);
  }
  toggle.onclick = () => open(panel.hidden);
  get(".fm-close").onclick = () => open(false);
  get(".fm-skip").onclick = nextTrack;
  get(".fm-power").onclick = () => {
    settings.radio = !settings.enabled || !settings.radio;
    enable();
    render();
  };
  get(".fm-horn").onclick = horn;
  for (const button of get(".fm-stations").children) button.onclick = () => tune(+button.dataset.station);
  for (const input of root.querySelectorAll("input")) {
    const level = () => {
      input.nextElementSibling.textContent = input.value + "%";
      input.style.setProperty("--level", input.value + "%");
    };
    level();
    input.oninput = () => {
      settings[input.name] = input.valueAsNumber / 100;
      if (input.name === "music" && settings.music) settings.radio = true;
      level();
      enable();
    };
    input.onkeydown = (e) => {
      if (e.key.startsWith("Arrow")) e.stopPropagation();
    };
    input.onpointerup = () => world.focus({ preventScroll: true });
  }
  root.addEventListener(
    "click",
    (e) => {
      if (e.target.closest("button")) world.focus({ preventScroll: true });
    },
    { signal },
  );
  world.addEventListener(
    "pointerdown",
    (e) => {
      if (!panel.hidden && !root.contains(e.target) && !e.target.closest("[data-action]")) open(false);
    },
    { capture: true, signal },
  );
  signal.addEventListener("abort", () => {
    clearTimeout(pauseTimer);
    player.pause();
    player.removeAttribute("src");
    player.load();
    root.remove();
  });
  render();
  return {
    connect(context, master) {
      volume = context.createGain();
      volume.gain.value = 0;
      context.createMediaElementSource(player).connect(volume).connect(master);
    },
    sync(inCar, retry) {
      const wanted = Boolean(volume && inCar && settings.enabled && settings.radio && settings.music);
      if (active !== wanted) {
        active = wanted;
        clearTimeout(pauseTimer);
        if (!active) {
          pauseTimer = setTimeout(() => {
            player.pause();
            playing = pending = false;
            render();
          }, 140);
        }
      }
      if (volume)
        volume.gain.setTargetAtTime(
          active ? 0.85 * settings.music ** 2 : 0,
          volume.context.currentTime,
          0.027,
        );
      if (active && (!failure || retry)) start();
      render();
    },
    close() {
      if (!panel.hidden) open(false);
    },
    key(e) {
      if (!["Escape", "KeyO", "KeyZ", "BracketLeft", "BracketRight"].includes(e.code)) return false;
      if (!panel.hidden && e.key === "Escape") open(false);
      else if (toggle.offsetWidth === 0) return false;
      else if (e.code === "KeyO" && (!place.regional || e.shiftKey)) open(panel.hidden);
      else if (e.code === "KeyZ") horn();
      else if (e.code === "BracketLeft" || e.code === "BracketRight")
        cycle(e.code === "BracketLeft" ? -1 : 1);
      else return false;
      e.preventDefault();
      return true;
    },
  };
}
