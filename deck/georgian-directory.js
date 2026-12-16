import { portfolio } from "./georgian-portfolio.js";

// Recent overlaps both Active and Exits in Georgian's directory.
const groups = {
  Recent: (company) => company.recent,
  Active: (company) => !company.exited,
  Exits: (company) => company.exited,
  All: () => true,
};

export function createDirectory(wall, texture, onLeave) {
  wall.innerHTML = `
    <div class="directory-head">
      <div><strong>Portfolio wall</strong><div class="directory-source">Unofficial · <a href="https://georgian.io/portfolio" target="_blank" rel="noopener noreferrer">Georgian directory ↗</a></div></div>
      <button class="directory-close">Close</button>
    </div>
    <div class="directory-browse">
      <div class="directory-tools">
        <div class="directory-filters" role="group" aria-label="Portfolio category"></div>
        <label>
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
          <input type="search" aria-label="Search companies" placeholder="Search companies"
            autocomplete="off" autocapitalize="off" spellcheck="false">
        </label>
      </div>
      <div class="directory-results">
        <div class="directory-grid"></div>
        <div class="directory-empty" hidden><p></p><button></button></div>
      </div>
      <div class="directory-caption"><span role="status"></span><span>Select a logo to enlarge</span></div>
    </div>
    <div class="directory-detail" hidden>
      <button class="directory-back">← Back to results</button>
      <div class="directory-zoom">
        <canvas width="254" height="114" aria-hidden="true"></canvas>
        <div aria-live="polite">
          <h2></h2><p></p>
        </div>
      </div>
      <div class="directory-nav">
        <button aria-label="Previous company">← Previous</button>
        <span></span>
        <button aria-label="Next company">Next →</button>
      </div>
    </div>`;
  const get = (s) => wall.querySelector(s);
  const filters = get(".directory-filters"),
    search = get("input"),
    results = get(".directory-results"),
    grid = get(".directory-grid"),
    empty = get(".directory-empty"),
    caption = get(".directory-caption span:last-child"),
    browse = get(".directory-browse"),
    detail = get(".directory-detail"),
    back = get(".directory-back");
  let category = "Recent", visible = [], selected = -1, version;
  const current = () => filters.querySelector('[aria-pressed="true"]');

  // Copy only the selected rectangles from the actual 11 × 8 wall. Inset
  // by a pixel to omit the dividers from the large view and the previews.
  function paint(canvas, company) {
    const index = portfolio.indexOf(company);
    canvas.getContext("2d").drawImage(texture.image,
      (index % 11) * 256 + 1, Math.floor(index / 11) * 116 + 1, 254, 114, 0, 0, 254, 114);
  }
  function refresh() {
    if (!wall.open || version === texture.version) return;
    version = texture.version;
    grid.querySelectorAll("canvas").forEach((canvas, i) => paint(canvas, visible[i]));
    if (selected >= 0) paint(get(".directory-zoom canvas"), visible[selected]);
  }
  function inspect(index) {
    selected = (index + visible.length) % visible.length;
    const company = visible[selected];
    paint(get(".directory-zoom canvas"), company);
    get("h2").textContent = company.name;
    get(".directory-zoom p").textContent = (company.recent ? "Recent · " : "") + (company.exited ? "Exit" : "Active");
    get(".directory-nav span").textContent = (selected + 1) + " of " + visible.length;
    for (const button of wall.querySelectorAll(".directory-nav button")) button.disabled = visible.length < 2;
    if (detail.hidden) {
      detail.hidden = false;
      browse.hidden = true;
      back.focus();
    }
  }
  function returnToGrid() {
    detail.hidden = true;
    browse.hidden = false;
    grid.children[selected].focus({ preventScroll: true });
    grid.children[selected].scrollIntoView({ block: "nearest" });
    selected = -1;
  }
  function show() {
    const query = search.value.trim().toLowerCase();
    const matches = portfolio.filter((company) => company.name.toLowerCase().includes(query));
    visible = matches.filter(groups[category]);
    if (category === "Recent") visible.sort((a, b) => a.name.localeCompare(b.name, "en"));
    for (const button of filters.children) button.setAttribute("aria-pressed", button.dataset.group === category);
    grid.replaceChildren();
    visible.forEach((company, i) => {
      const tile = document.createElement("button");
      const canvas = document.createElement("canvas");
      canvas.width = 254;
      canvas.height = 114;
      tile.append(canvas);
      tile.setAttribute("aria-label", company.name);
      tile.title = company.name;
      tile.onclick = () => inspect(i);
      grid.append(tile);
    });
    empty.hidden = Boolean(visible.length);
    if (!visible.length) {
      get(".directory-empty p").textContent = matches.length ? "No matches in " + category : "No companies found";
      get(".directory-empty button").textContent = matches.length ? "Show matches in All" : "Clear search";
      get(".directory-empty button").onclick = () => {
        if (matches.length) category = "All";
        else search.value = "";
        show();
        search.focus();
      };
    }
    get(".directory-caption span").textContent = visible.length + (visible.length === 1 ? " company" : " companies");
    caption.hidden = !visible.length;
    results.scrollTop = 0;
    version = undefined;
    refresh();
  }
  for (const [name, include] of Object.entries(groups)) {
    const button = document.createElement("button");
    button.dataset.group = name;
    button.innerHTML = name + " <span>" + portfolio.filter(include).length + "</span>";
    button.onclick = () => { category = name; show(); };
    filters.append(button);
  }
  back.onclick = returnToGrid;
  get(".directory-nav button").onclick = () => inspect(selected - 1);
  get(".directory-nav button:last-child").onclick = () => inspect(selected + 1);
  get(".directory-close").onclick = () => wall.close();
  search.oninput = show;
  function dismiss() {
    if (selected >= 0) returnToGrid();
    else if (search.value) {
      search.value = "";
      show();
      search.focus();
    } else wall.close();
  }
  wall.oncancel = (e) => { e.preventDefault(); dismiss(); };
  wall.onkeydown = (e) => {
    e.stopPropagation();
    if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
    if (e.key === "Escape") {
      e.preventDefault();
      if (!e.repeat) dismiss();
    } else if (selected >= 0) {
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        inspect(selected + (e.key === "ArrowRight" ? 1 : -1));
      }
    } else if (e.target === search) {
      if (e.key === "Enter" || e.key === "ArrowDown") {
        e.preventDefault();
        if (e.key === "Enter" && visible.length === 1) grid.firstElementChild.click();
        else grid.firstElementChild?.focus();
      }
    } else if (grid.contains(e.target) && e.key.startsWith("Arrow")) {
      e.preventDefault();
      const cols = getComputedStyle(grid).gridTemplateColumns.split(" ").length;
      const delta = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols };
      const next = Array.prototype.indexOf.call(grid.children, e.target) + delta[e.key];
      grid.children[next]?.focus();
    }
  };
  wall.onclose = () => {
    // The close event can arrive after a quick reopen.
    if (wall.open) return;
    grid.replaceChildren();
    onLeave();
  };
  return {
    open() {
      browse.hidden = false;
      detail.hidden = true;
      selected = -1;
      search.value = "";
      category = "Recent";
      wall.showModal();
      show();
      current().focus({ preventScroll: true });
    },
    refresh,
  };
}
