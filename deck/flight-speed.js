export const rates = [1, 2, 4, 8, 10, 20];

export function createFlightSpeed(box, signal, selectRate) {
  const world = box.closest("[data-testid=world]");
  const root = document.createElement("div");
  root.className = "flight-time";
  root.innerHTML = `
    <button type="button" class="flight-speed" aria-expanded="false">
      <svg width="17" height="17" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
        <path d="M1 3.5Q1 2.4 2 3L10 10 2 17Q1 17.6 1 16.5ZM10 3.5Q10 2.4 11 3L19 10 11 17Q10 17.6 10 16.5Z"/>
      </svg>
      <span></span>
    </button>
    <div class="flight-speed-panel" role="group" aria-label="Flight speed" hidden>
      <header>Flight speed<small></small></header>
      <div>${rates.map((r) => `<button type="button" data-rate="${r}">${r}×</button>`).join("")}</div>
    </div>`;
  box.querySelector(".flight-bearing").append(root);
  const toggle = root.querySelector(".flight-speed");
  const label = toggle.querySelector("span");
  const panel = root.querySelector(".flight-speed-panel");
  const hint = panel.querySelector("small");
  const options = panel.querySelectorAll("button");

  function close() {
    if (panel.hidden) return;
    panel.hidden = true;
    toggle.setAttribute("aria-expanded", "false");
  }
  toggle.addEventListener("click", () => {
    if (!panel.hidden) return close();
    panel.hidden = false;
    toggle.setAttribute("aria-expanded", "true");
  });
  for (const choice of options) {
    choice.addEventListener("click", () => {
      close();
      world.focus({ preventScroll: true });
      selectRate(Number(choice.dataset.rate));
    });
  }
  root.addEventListener("pointerdown", (event) => {
    // keep flight keys on the canvas while using the mouse.
    event.stopPropagation();
    event.preventDefault();
  });
  root.addEventListener("focusout", (event) => {
    if (!root.contains(event.relatedTarget)) close();
  });
  document.addEventListener(
    "pointerdown",
    (event) => {
      if (!panel.hidden && !root.contains(event.target)) close();
    },
    { capture: true, signal },
  );
  world.addEventListener(
    "keydown",
    (event) => {
      // keep continuous controls on the canvas while the pilot picks a speed.
      if (panel.hidden || event.repeat || ["Tab", "Enter", "Shift"].includes(event.key)) return;
      if (event.code.startsWith("Arrow") || ["KeyW", "KeyA", "KeyS", "KeyD", "KeyQ", "Space"].includes(event.code))
        return;
      if (event.key === "Escape") {
        event.stopPropagation();
        world.focus({ preventScroll: true });
      }
      close();
    },
    { capture: true, signal },
  );

  let previousRate, previousHint;
  return (pose) => {
    if (!pose) return close();
    const { rate, maxRate, y, turnback, state } = pose;
    let tip = "";
    if (maxRate === 4) tip = "Up to 4× below 65 m";
    if (maxRate === 1) {
      if (turnback) tip = "Turning back";
      else if (state === 3) tip = "Recover from stall";
      else if (state === 5) tip = "Reset to fly again";
      else tip = state === 2 && y < 65 ? "Climb to 65 m" : "Release brake";
    }
    if (rate === previousRate && tip === previousHint) return;
    previousRate = rate;
    previousHint = tip;
    label.textContent = rate + "×";
    toggle.ariaLabel = "Flight speed " + rate + "×" + (tip ? " · " + tip : "");
    toggle.title = "Flight speed · " + (tip || "[ slower · ] faster · 0 reset");
    toggle.toggleAttribute("data-fast", rate > 1);
    toggle.toggleAttribute("data-locked", maxRate === 1);
    hint.textContent = tip || "[ slower · ] faster · 0 reset";
    for (const choice of options) {
      choice.disabled = maxRate === 1 || Number(choice.dataset.rate) > maxRate;
      choice.setAttribute("aria-pressed", String(Number(choice.dataset.rate) === rate));
    }
  };
}
