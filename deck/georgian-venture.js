import { marketChart, clusterRack, lightRack } from "./georgian-charts.js";
import { createEconomy } from "./georgian-economy.js";
import { firmIcon } from "./georgian-identities.js";
import { rushLogo, clusterIcon, icon } from "./georgian-rush-art.js";

const lanes = [
  ["serve", "Inference"],
  ["research", "Research"],
  ["train", "Training"],
];
const fmt = (n) => Number(n.toFixed(1)).toLocaleString("en-CA");
const money = (n) => (n < 0 ? "−" : "") + "$" + fmt(Math.abs(n)) + "M";
const signed = (n) => (n > 0 ? "+" : "") + money(n);

const scalar = (n) => Number(n.toFixed(3));
const delta = (n) => (n > 0 ? "+" + n : n);
function details(state, plan, next, history) {
  const m = next.marketDetail,
    c = next.costDetail,
    d = state.deal;
  const perk = (key) => state.portfolio.filter((h) => h.perk === key).length;
  const line = (key, value) => `<div><span>${key}</span><b>${value}</b></div>`;
  return `<h2>Inside Q${state.turn}</h2><p>Based on your current allocation. Money is in millions of simulated dollars.</p>
    <div class="cr-math">
    <section><h3>Inference market</h3>
    ${line("Base demand", m.baseBuyers)}
    ${line("Growth / shock / loyalty / referrals", [m.trend, m.demandShock, m.reputation, m.referrals].map(delta).join(" / "))}
    ${line("Rival capacity / shock", m.rivalCapacity + " / " + delta(m.rivalShock))}
    ${line("Buyers − rivals", m.buyers + " − " + m.rivals + " = " + state.demand)}
    ${line("Capacity, rounded down", plan.serve + " × " + state.efficiency + " → " + m.offered)}
    ${line("Sold / unsold capacity", m.served + " / " + (m.offered - m.served))}
    ${line("Unit price", money(m.floor) + " + " + (m.buyers - m.volume) + " ÷ " + m.slope + " = " + money(next.price))}
    ${line("Revenue", m.served + " × " + money(next.price) + " = " + money(next.revenue))}
    ${marketChart(m, "cr-detail-fade")}
    <p>Rivals fill orders first. Every contract you sell lowers the price on all units by $0.2M. Serve at least 60% of remaining buyers to gain one loyalty point. Serving less than 40% costs one point. Loyalty ranges from −2 to +2. No available buyers leaves loyalty unchanged.</p>
    ${line("Next loyalty / rival capacity", delta(m.nextReputation) + " / " + m.nextRivals)}
    <p>Rivals add or retire one unit per two unfilled orders above or below four, bounded to 4–24 before shocks.</p></section>
    <section><h3>Fund cash flow</h3>
    ${line("Starting cash", money(state.cash))}
    ${line("Overhead + maintenance", money(c.fixed) + " + " + money(c.maintenance))}
    ${line("Power · $" + state.power + "M per active cluster", "$" + scalar(c.power) + "M")}
    ${line("Training surcharge", money(c.training))}
    ${line("Hosting savings", money(c.savings))}
    ${line("Operating costs", money(next.burn))}
    ${line("Hardware / equity", money(c.capex) + " / " + money(c.investment))}
    ${line("Change before exits", signed(next.net))}
    ${line("Projected cash before exits", money(next.cash))}
    <h3>Research &amp; training</h3>
    <p>Efficiency gain = 0.04 × ${plan.research} research clusters × ${1 + 0.5 * perk("research")} perk ÷ ${state.efficiency} current efficiency.</p>
    ${line("Next quarter", state.efficiency + " + " + scalar(next.researchGain) + " → " + next.efficiency + "×")}
    <p>AGI gain = 0.88 × ${plan.train} training clusters × ${state.efficiency} efficiency × ${state.training} market × ${scalar(1 + 0.2 * perk("training"))} perk.</p>
    ${line("AGI, capped at 100%", fmt(state.agi) + " + " + scalar(next.trainingGain) + " → " + fmt(next.agi) + "%")}
    <p>Cash and progress round to tenths. Efficiency rounds to hundredths. Research starts paying off next quarter.</p></section>
    <section><h3>Startup returns</h3>
    ${
      d
        ? `<p>${d.name} offers ${d.stake}% for ${money(d.cost)}. Its ${d.dilution}% dilution applies once, in Q${state.turn + 1}.</p>
    ${line("Post-money valuation", money(d.cost) + " ÷ " + d.stake + "% = " + money(d.valuation))}
    ${line("Stake after dilution", scalar(d.stake * (1 - d.dilution / 100)) + "%")}
    ${line("Base payout on success", money(((d.valuation * d.multiple * d.stake) / 100) * (1 - d.dilution / 100)))}
    <p>In Q${d.exit}, ${d.risk}% failure risk means a failed deal pays zero. On success the valuation is multiplied by ${d.multiple}×, the sector factor and your diluted stake.</p>`
        : "<p>No new offer this quarter.</p>"
    }
    <p>The sector factor averages 1 and the sector index, limited to 0.70–1.30×. Hosting and cloud use (price − power) ÷ 1.7. Chips use rival sales ÷ 12. Vision and agents use 2 ÷ price. Retail and payments use total sales ÷ 18. Data multiplies that by this quarter’s training factor.</p>
    ${next.exits.map((f) => line(f.name + " if successful", f.factor + "× · " + money(f.payout))).join("")}
    <h3>Quarter history</h3>
    ${history.length ? history.map((h) => line("Q" + h.turn + " · " + money(h.revenue) + " sales · " + money(h.exits) + " exits", money(h.cash))).join("") : "<p>Run the first quarter to start your ledger.</p>"}
    </section></div>`;
}

export function playVenture({ signal, onClose, onFinish, practice = false } = {}) {
  if (signal?.aborted || document.querySelector("dialog.compute-rush")) return;
  if (!document.querySelector("link[data-compute-rush]")) {
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = new URL("georgian-venture.css", import.meta.url);
    css.dataset.computeRush = "";
    document.head.append(css);
  }
  const dialog = document.createElement("dialog");
  dialog.className = "compute-rush";
  dialog.setAttribute("aria-label", "Compute Rush");
  const find = (s) => dialog.querySelector(s);
  const put = (s, t) => {
    find(s).textContent = t;
  };
  let game, state, plan, history, award, returnFocus;
  dialog.innerHTML = `<div class="cr-shell">
    <header>
      <div class="cr-host">Georgian</div><h1>${rushLogo}<span>Compute <em>Rush</em></span></h1>
      <small class="cr-practice">Unofficial fan game${practice ? " · No garage credits" : " · Fictional fund"}</small>
      <button class="cr-help" aria-label="How to play" title="How to play (?)" aria-keyshortcuts="?">${icon("help")}<span>How to play</span></button>
      <button class="cr-close" aria-label="Leave Compute Rush" title="Leave Compute Rush">${icon("close")}</button>
    </header>
    <main tabindex="-1"></main>
    <aside hidden tabindex="-1"><button class="cr-return">${icon("back")} Back to game</button><div></div></aside>
    </div>`;
  const main = find("main"),
    aside = find("aside");
  function info(content) {
    if (content) {
      returnFocus = document.activeElement;
      find("aside>div").innerHTML = content;
    }
    aside.hidden = !content;
    main.hidden = !!content;
    find(".cr-help").hidden = !!content;
    (content ? aside : returnFocus || main).focus({ preventScroll: true });
    dialog.scrollTop = 0;
    if (!content) returnFocus?.scrollIntoView({ block: "nearest" });
  }
  find(".cr-return").onclick = () => info();
  find(".cr-help").onclick = () =>
    info(`<h2>How to play</h2>
    <div class="cr-guide">
    <p><b>Independent fan game.</b> Georgian and its portfolio companies have no affiliation with this project and do not endorse it. All deals, prices and returns are fictional. Visit <a href="https://georgian.io/portfolio" target="_blank" rel="noopener noreferrer">Georgian’s directory</a> for its published portfolio.</p>
    <h3>Your goal</h3><p>Run an AI fund for up to 12 quarters. Reach 100% AGI and exit at least one investment for more than you paid. Stay solvent through the winning quarter.</p>
    <h3>Balance your clusters</h3><p>Inference brings in cash. Each extra contract lowers the market price. Research makes future clusters more efficient. Training moves the AGI gauge. Increasing a slider uses idle clusters first, then moves clusters from your largest other allocation.</p>
    <h3>Grow without going broke</h3><p>Hardware takes two quarters to arrive. You pay for all installed clusters, even idle ones. Power is charged only on active clusters. Orders and investments need cash upfront.</p>
    <h3>Pick your deals</h3><p>Each startup offers a stake for one quarter. Its perk starts the next quarter and lasts through exit. Your ownership dilutes once. The sector affects your payout and a failed investment pays zero.</p>
    <h3>Check the numbers</h3><p>Use Show math (M) for the market curve, costs, growth, exit calculations and your ledger. Run a quarter with Ctrl or ⌘ + Enter. The model uses fictional firms and game assumptions.</p></div>`);
  const close = () => dialog.close();
  find(".cr-close").onclick = close;
  dialog.oncancel = (e) => {
    if (!aside.hidden) {
      e.preventDefault();
      info();
    }
  };
  dialog.onkeydown = (e) => {
    e.stopPropagation();
    if (e.repeat && ["Enter", " "].includes(e.key)) e.preventDefault();
    if (e.repeat || e.altKey || !aside.hidden) return;
    if (e.ctrlKey || e.metaKey) {
      if (e.key === "Enter" && !state.done) {
        e.preventDefault();
        find(".cr-run").click();
      }
    } else if (e.key === "?") find(".cr-help").click();
    else if (!state.done && e.key.toLowerCase() === "m") find(".cr-math-btn").click();
  };
  dialog.onkeyup = (e) => e.stopPropagation();
  dialog.onclose = () => {
    signal?.removeEventListener("abort", close);
    dialog.remove();
    onClose?.();
  };
  function balance() {
    plan.serve = Math.min(6, Math.ceil(state.demand / state.efficiency), state.capacity);
    plan.research = state.turn <= 3 ? Math.min(2, state.capacity - plan.serve) : 0;
    plan.train = state.capacity - plan.serve - plan.research;
  }
  const idle = () => state.capacity - plan.serve - plan.research - plan.train;
  function allocate(key, value) {
    plan[key] = Math.max(0, Math.min(value, state.capacity));
    const [a, b] = lanes.map(([k]) => k).filter((k) => k !== key);
    while (idle() < 0) plan[plan[a] > plan[b] ? a : b]--;
    preview();
  }
  function preview() {
    const n = game.preview(plan),
      m = n.marketDetail,
      s = state;
    for (const [key] of lanes) {
      const row = find(".cr-lane." + key),
        range = row.querySelector("input");
      row.querySelector("output").textContent = plan[key];
      range.value = plan[key];
      range.setAttribute("aria-valuetext", plan[key] + " of " + s.capacity + " clusters");
      row.style.setProperty("--fill", (plan[key] * 100) / s.capacity + "%");

      row.querySelector(".less").disabled = plan[key] === 0;
      row.querySelector(".more").disabled = plan[key] === s.capacity;
    }
    put(".cr-idle", idle() ? idle() + " idle" : "All assigned");
    find(".cr-idle").classList.toggle("unused", idle() > 0);
    put(".serve small", n.served + " / " + s.demand + " contracts");
    put(".research small", n.efficiency.toFixed(2) + "× next quarter");
    put(".train small", "+" + fmt(n.agi - s.agi) + "% AGI");
    put(".cr-rate", money(n.price));
    put(".cr-market-count", m.buyers + " buyers · " + m.rivals + " served by rivals");
    put(".cr-cash-next", signed(n.net));
    put(".cr-future", "→ " + fmt(n.agi) + "%");
    find(".cr-progress span").style.width = n.agi + "%";
    put(".cr-revenue", money(n.revenue));
    put(".cr-spend", money(n.costDetail.capex + n.costDetail.investment));
    put(".cr-burn", money(n.burn));
    put(".cr-total", money(n.cash));
    find(".cr-total").classList.toggle("negative", n.cash < 0);
    find(".cr-cash-next").classList.toggle("negative", n.net < 0);
    lightRack(find(".cr-graphic"), plan);
    find(".cr-buy").setAttribute("aria-pressed", !!plan.buy);
    const late = s.turn + s.lag > s.turns;
    find(".cr-buy").disabled = late;
    put(".cr-buy span", late ? "Orders closed" : plan.buy ? "Undo order" : "Order for " + money(s.capex));
    if (s.deal) {
      find(".cr-fund").setAttribute("aria-pressed", plan.fund);
      put(
        ".cr-fund span",
        plan.fund ? "Undo investment" : "Invest " + money(s.deal.cost) + " for " + s.deal.stake + "%",
      );
    }
    put(".cr-exits", n.exits.map((e) => e.name + " · " + money(e.payout) + " if successful").join(" / "));
    const proceeds = n.exits.reduce((total, f) => total + f.payout, 0);
    const shortfall =
      proceeds >= -n.cash
        ? "Need " + money(-n.cash) + " from exits to stay solvent."
        : "This plan runs out of cash.";
    put(
      ".cr-notice",
      !n.valid
        ? n.error
        : n.cash < 0
          ? shortfall
          : m.offered > m.served
            ? "Capacity exceeds demand. Idle clusters save power."
            : "",
    );
    find(".cr-run").disabled = !n.valid;
  }

  function advance() {
    const n = game.preview(plan);
    if (state.done || !n.valid) return;
    const previous = state;
    state = game.advance(plan);
    history.push({
      turn: previous.turn,
      revenue: n.revenue,
      exits: state.returns - previous.returns,
      cash: state.cash,
    });
    if (state.done) award = onFinish?.(state) ?? 0;
    render();
    (find(".cr-replay") || find(".cr-run") || main).focus({ preventScroll: true });
    dialog.scrollTop = 0;
  }
  function render() {
    const s = state,
      d = s.deal;
    if (s.done) {
      main.innerHTML = `<section class="cr-end">
        ${rushLogo}<small>Quarter ${s.turn} of ${s.turns}</small><h2>${s.won ? "AGI achieved" : "Run over"}</h2>
        <p>${s.reason}</p>
        <strong>${s.won ? (practice ? "Practice win · No garage credits" : award > 0 ? "+" + fmt(award) + " CR" : "Prize already claimed") : ""}</strong>
        <p>${money(s.cash)} cash · ${fmt(s.agi)}% AGI · ${s.wins} profitable ${s.wins === 1 ? "exit" : "exits"}</p>
        <div class="cr-results">${s.log.join(" ")}</div>
        <button class="cr-replay cr-primary">Play again ${icon("next")}</button><button class="cr-back">${practice ? "Main menu" : "Back to office"}</button>
      </section>`;
      find(".cr-replay").onclick = () => {
        start();
        main.focus({ preventScroll: true });
      };
      find(".cr-back").onclick = close;
      return;
    }
    // Keep the player's split. Newly delivered clusters start unassigned.
    if (!plan) {
      plan = {};
      balance();
    }
    plan.fund = false;
    plan.buy = 0;
    main.innerHTML = `<div class="cr-play">
      <div class="cr-status">
        <div class="cr-clock"><small>${icon("calendar")}Quarter</small><div class="cr-duration"><b>Q${s.turn} <i>/ ${s.turns}</i></b>
          <div aria-hidden="true">${Array.from({ length: s.turns }, (_, i) => `<i class="${i < s.turn - 1 ? "past" : i === s.turn - 1 ? "now" : ""}"></i>`).join("")}</div></div>
        </div>
        <div><small>${icon("cash")}Cash</small><div><strong>${money(s.cash)}</strong><span title="Change before exits" class="cr-cash-next"></span></div></div>
        <div class="cr-agi"><small>${icon("mind")}AGI target · 100%</small><div><strong>${fmt(s.agi)}%</strong><span class="cr-future" title="Projected progress"></span></div>
          <div class="cr-progress"><span></span><b style="width:${s.agi}%"></b></div></div>
        <div><small>${icon("gain")}Profitable exits</small><div><strong>${s.wins} <i>/ 1</i></strong><span>${money(s.returns)} returned</span></div></div>
      </div>
      <section class="cr-market" aria-label="Inference market">
        <div class="cr-graphic">${clusterRack(s.capacity)}</div>
        <div class="cr-market-data">
          <div class="cr-live">${icon("pulse")} Inference market</div>
          <h2>${s.market}</h2>
          <div class="cr-price"><strong class="cr-rate"></strong> per contract</div>
          <div class="cr-facts"><span>${icon("people")}<span class="cr-market-count"></span></span>
          <span>${icon("bolt")} $${s.power}M per active cluster</span></div>
        </div>
      </section>
      <section class="cr-compute" aria-label="Compute allocation">
        <div class="cr-row"><h2>${s.capacity} clusters</h2><span class="cr-idle"></span><button class="cr-auto">${icon("auto")} Auto split</button></div>
        <div class="cr-lanes">
        ${lanes
          .map(
            ([key, title]) => `<div class="cr-lane ${key}">
          <div class="cr-lab"><div>${clusterIcon(key)}</div><label for="rush-${key}">${title}</label><small></small></div>
          <input id="rush-${key}" type="range" min="0" max="${s.capacity}" step="1">
          <div class="cr-step"><button aria-label="Remove one cluster from ${title}" class="less">${icon("minus")}</button>
          <output for="rush-${key}" aria-label="${title} allocation"></output>
          <button aria-label="Add one cluster to ${title}" class="more">${icon("plus")}</button></div>
        </div>`,
          )
          .join("")}
        </div>
        <div class="cr-order">${clusterIcon("package")}<div><h3>Add ${s.units} clusters</h3>
        <p>${s.turn + s.lag > s.turns ? "Delivery would be after Q12" : "Arrives Q" + (s.turn + s.lag)} · ${s.efficiency.toFixed(2)}× current efficiency</p></div>
        <button class="cr-buy">${icon("tick")}<span></span></button>
        <div class="cr-orders">${s.orders.map((o) => "+" + o.units + " arriving Q" + o.turn).join(" · ")}</div></div>
      </section>
      <section class="cr-deal">
        <div class="cr-pitch"><div class="cr-deal-label">${icon("pitch")} Startup pitch</div>
        ${
          d
            ? `<div class="cr-firm-row">${firmIcon(d.name)}<div><h2>${d.name}</h2><p>${d.sector}</p></div></div>
          <p class="cr-perk">${icon("bolt")}${d.description.slice(d.sector.length + 3)}</p></div>
          <div class="cr-terms">
            <div>Valuation<b>${money(d.valuation)}</b></div>
            <div>Base multiple<b>${d.multiple}×</b></div>
            <div>Failure risk<b>${d.risk}%</b></div>
            <div>Exit quarter<b>Q${d.exit}</b></div>
          </div>
          <div class="cr-action"><button class="cr-fund">${icon("tick")}<span></span></button>
            <p>${d.dilution}% dilution · ${money(d.cost * d.multiple * (1 - d.dilution / 100))} base payout</p></div>`
            : "<h2>Final quarter</h2><p>No new pitch. Finish training and settle your holdings.</p></div>"
        }
        <div class="cr-holdings"><h3>${icon("briefcase")} Portfolio <span>${s.portfolio.length}</span></h3>
          ${s.portfolio.map((p) => `<p>${firmIcon(p.name)}${p.name} <b>${p.stake}% → Q${p.exit}</b></p>`).join("") || "<p>No investments yet</p>"}
          <p class="cr-exits"></p>
        </div>
      </section>
      <div class="cr-updates">${icon("target")}<span role="status" class="cr-news">${s.turn === 1 ? "Reach 100% AGI and close a profitable exit by Q12. Keep cash at or above zero." : s.log.join(" ")}</span></div>
      <footer>
        <div class="cr-notice" role="alert"></div>
        <button class="cr-math-btn" title="Show math (M)" aria-label="Show math" aria-keyshortcuts="m">${icon("math")}<span>Show math</span></button>
        <div><small>Revenue</small><b class="cr-revenue"></b></div>
        <div class="cr-outlay"><small>Investment</small><b class="cr-spend"></b></div>
        <div class="cr-operating"><small>Operating costs</small><b class="cr-burn"></b></div>
        <div><small>Cash before exits</small><b class="cr-total"></b></div>
        <button class="cr-primary cr-run" title="Run quarter (Ctrl or ⌘ + Enter)" aria-keyshortcuts="Control+Enter Meta+Enter">Run Q${s.turn} ${icon("next")}</button>
      </footer></div>`;
    if (d)
      find(".cr-fund").onclick = () => {
        plan.fund = !plan.fund;
        preview();
      };
    for (const [key] of lanes) {
      const row = find(".cr-lane." + key);
      row.querySelector("input").oninput = (e) => allocate(key, +e.target.value);
      row.querySelector(".less").onclick = () => allocate(key, plan[key] - 1);
      row.querySelector(".more").onclick = () => allocate(key, plan[key] + 1);
    }
    find(".cr-auto").onclick = () => {
      balance();
      preview();
    };
    find(".cr-buy").onclick = () => {
      plan.buy = 1 - plan.buy;
      preview();
    };
    find(".cr-math-btn").onclick = () => info(details(s, plan, game.preview(plan), history));
    find(".cr-run").onclick = advance;
    preview();
  }
  function start() {
    game = createEconomy();
    state = game.state;
    history = [];
    plan = null;
    render();
    dialog.scrollTop = 0;
  }
  start();
  signal?.addEventListener("abort", close, { once: true });
  document.body.append(dialog);
  dialog.showModal();
  main.focus({ preventScroll: true });
  dialog.scrollTop = 0;
  return dialog;
}
