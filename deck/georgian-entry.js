// Use the same disclosure at the entrance and in the sources panel.
const disclaimer =
  "Nothing presented here should be constituted as investment, legal or regulatory advice. " +
  "The statements and representations made here don’t necessarily reflect the views of Georgian. " +
  "Any discussion of portfolio companies or customers is for illustration purposes only and may not be reflective of Georgian’s investment strategy or the performance of any Georgian portfolio company or fund.";

export function createEntry(dialog, onContinue, onBack) {
  dialog.innerHTML = `
    <div class="entry-copy" tabindex="0" autofocus>
      <h2 id="entry-title">Unofficial fan project</h2>
      <p id="entry-note">This independent game has no affiliation with or endorsement from Georgian, its portfolio companies, Madalin Mihailescu or David Tingle.</p>
      <p class="office-disclaimer" id="entry-disclaimer"></p>
    </div>
    <div class="entry-read">
      <progress max="4000" value="0" aria-label="Disclosure reading time"></progress>
      <span role="status"></span>
    </div>
    <div class="entry-actions">
      <button class="entry-back">Back outside</button>
      <button class="entry-continue" disabled aria-keyshortcuts="E Enter">
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5">
          <rect x="3" y="7" width="10" height="8" rx="2"/><path d="M5 7V4a3 3 0 0 1 6 0v3"/>
        </svg>
        I acknowledge <kbd aria-hidden="true">E</kbd>
      </button>
    </div>`;
  dialog.setAttribute("aria-labelledby", "entry-title");
  dialog.setAttribute("aria-describedby", "entry-note entry-disclaimer");
  dialog.querySelector(".office-disclaimer").textContent = disclaimer;
  const proceed = dialog.querySelector(".entry-continue");
  const copy = dialog.querySelector(".entry-copy");
  const progress = dialog.querySelector("progress");
  const status = dialog.querySelector('[role="status"]');
  let frame, last;
  function update() {
    const seconds = Math.ceil((progress.max - progress.value) / 1000);
    const scroll = copy.scrollTop + copy.clientHeight < copy.scrollHeight - 1;
    proceed.disabled = seconds > 0 || scroll;
    const message = scroll
      ? "Scroll to the end to acknowledge" + (seconds ? " · " + seconds + "s" : "")
      : seconds
        ? "Please read · Unlocks in " + seconds + "s"
        : "You can now acknowledge";
    if (status.textContent !== message) status.textContent = message;
  }
  // Only count visible time. A hidden tab must not clear the notice on return.
  function count(now) {
    if (!dialog.open || document.hidden) return;
    if (last != null) progress.value = Math.min(progress.max, progress.value + Math.max(0, now - last));
    last = now;
    update();
    if (progress.value < progress.max) frame = requestAnimationFrame(count);
  }
  function visibility() {
    cancelAnimationFrame(frame);
    last = null;
    if (dialog.open && !document.hidden) frame = requestAnimationFrame(count);
  }
  const size = new ResizeObserver(update);
  copy.onscroll = update;
  dialog.onclose = () => {
    if (dialog.open) return;
    cancelAnimationFrame(frame);
    document.removeEventListener("visibilitychange", visibility);
    size.disconnect();
  };
  function finish(next) {
    if (!dialog.open) return;
    dialog.close();
    next();
  }
  proceed.onclick = () => {
    update();
    if (!proceed.disabled && !document.hidden) finish(onContinue);
  };
  dialog.querySelector(".entry-back").onclick = () => finish(onBack);
  dialog.oncancel = (event) => {
    event.preventDefault();
    finish(onBack);
  };
  dialog.onkeyup = (event) => event.stopPropagation();
  dialog.onkeydown = (event) => {
    event.stopPropagation();
    if (event.metaKey || event.altKey || event.ctrlKey) return;
    if (event.code === "KeyE" || event.key === "Enter") {
      event.preventDefault();
      if (!event.repeat) (event.key === "Enter" && event.target.matches("button") ? event.target : proceed).click();
    }
  };
  return () => {
    progress.value = 0;
    proceed.disabled = true;
    dialog.showModal();
    copy.scrollTop = 0;
    update();
    size.observe(copy);
    document.addEventListener("visibilitychange", visibility);
    visibility();
  };
}

// Keep interpretations and fictional mechanics distinct from linked material.
export function openOfficeSources(dialog, onClose) {
  if (dialog.open) return;
  const link = (url, label) => `<a href="${url}" target="_blank" rel="noopener noreferrer">${label} ↗</a>`;
  dialog.setAttribute("aria-label", "About this fan project and its sources");
  dialog.innerHTML = `
    <button class="sources-close" aria-label="Close sources">×</button>
    <h2>About this visit</h2>
    <div class="sources-body">
      <p><b>Independent fan game.</b> This project has no affiliation with or endorsement from Georgian, its portfolio companies, Madalin Mihailescu or David Tingle. The game does not speak for them.</p>
      <h3>Disclaimer</h3>
      <p class="office-disclaimer">${disclaimer}</p>
      <h3>The office</h3>
      The rooms and skyline are artistic interpretations. Look south by the Fiix sign or upstairs café to see the ${link("https://www.cntower.ca/", "CN Tower")}.
      <div>${link("https://georgian.io/contact", "Address")} ${link("https://georgian.io/careers", "Office photos")} ${link("https://www.linebox.ca/work/georgian-partners", "Interiors")} ${link("https://georgian.io/transferred-learnings", "Events")}</div>
      <h3>Table tennis</h3>
      Your opponent is a fictional depiction of ${link("https://georgian.io/team/madalin-mihailescu", "Madalin Mihailescu")}. The match and movements are fictional. We adapted the head model from Blender Studio.
      <div>${link("https://download.blender.org/demo/asset-bundles/human-base-meshes/", "Blender Studio mesh")}</div>
      <h3>Pool</h3>
      The fictional match on floor 15 features a 3D player based on ${link("https://georgian.io/team/david-tingle", "David Tingle’s portrait")}. We estimated his side profile. The game calculates each shot and animates the player using the same Blender Studio base mesh as table tennis.
      <h3>Portfolio and Compute Rush</h3>
      The portfolio wall reflects the published directory. The startups, prices, returns and awards in Compute Rush are fictional.
      <div>${link("https://georgian.io/portfolio", "Portfolio")}</div>
    </div>`;
  const close = dialog.querySelector("button");
  close.onclick = () => dialog.close();
  dialog.onclose = () => {
    if (dialog.open) return;
    dialog.onclose = null;
    dialog.replaceChildren();
    onClose();
  };
  dialog.showModal();
  close.focus({ preventScroll: true });
}
