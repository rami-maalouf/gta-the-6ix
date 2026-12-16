import { ventureReward } from "./venture-reward.js";

// Compute Rush uses fictional firms. All dollar amounts are millions, and
// garage credits are awarded separately by the host after a successful run.
const quarters = 12;

// Absorb binary roundoff at exact decimal ties, e.g. $5M + 7 × $0.95M.
const money = (n) => Math.round(n * 10 + 1e-9) / 10;
const hundredths = (n) => Math.round(n * 100 + 1e-9) / 100;

// name, market, investment, post-money ownership %, failure %, valuation
// multiple at exit, dilution at the next round %, holding period, active perk.
const startups = [
  ["Pine Relay", "Hosting", 8, 20, 0, 1.75, 10, 3, "power"],
  ["Harbour Lens", "Vision", 12, 12, 30, 4, 20, 3, "training"],
  ["Mint Circuit", "Chips", 16, 20, 40, 5, 25, 4, "hardware"],
  ["Polar Cart", "Retail", 6, 15, 10, 2, 20, 2, "sales"],
  ["Echo Archive", "Data", 9, 18, 25, 3.5, 15, 3, "research"],
  ["Ridge Cloud", "Hosting", 10, 20, 15, 2.4, 10, 3, "power"],
  ["Finch Compute", "Chips", 14, 14, 35, 4.5, 20, 3, "hardware"],
  ["Orbit Notes", "Agents", 9, 15, 20, 3, 20, 2, "training"],
  ["Canal Labs", "Data", 8, 16, 15, 2.5, 10, 2, "research"],
  ["Spruce Pay", "Payments", 6, 12, 10, 2, 15, 2, "sales"],
  ["Cherry Stack", "Cloud", 5, 10, 0, 1.5, 10, 1, "power"],
];

const perks = {
  power: "$2M less burn",
  training: "+20% training",
  hardware: "$5M off CapEx",
  research: "+50% research",
  sales: "+3 contracts",
};

// Changes in the number of buyers and rival contracts, power per active
// cluster and training productivity. Prices come from the bids, never a card.
const markets = [
  ["Cloud launch", 0, 0, 0.3, 1],
  ["Price war", 3, 9, 0.3, 1],
  ["Power crunch", -1, -3, 0.95, 1],
  ["Training breakthrough", -2, 0, 0.3, 1.4],
  ["Enterprise rush", 3, 0, 0.3, 1],
  ["Cheap hydro", 0, 2, 0.1, 1],
  ["Budget cuts", -5, 0, 0.3, 1],
  ["Product launch", 3, 1, 0.4, 1],
];

function count(s, perk) {
  return s.portfolio.filter((company) => company.perk === perk).length;
}

const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
// Fictional contract auction. At $1.2M, 22 contracts are wanted at launch.
// Each $1M increase prices five buyers out. Rivals have delivery priority.
const floor = 1.2;
const slope = 5;
const referencePrice = 2;
const initialRivals = 12;
const initialBuyers = 22;
const referenceGap = Math.round((referencePrice - floor) * slope);
const referenceVolume = initialBuyers - referenceGap;

function clearMarket(s, offered) {
  const served = Math.min(s.demand, offered);
  const volume = s.rivals + served;
  const price = money(floor + (s.buyers - volume) / slope);
  // Entry and retirement react to realized prices. Temporary supply shocks
  // roll off, while installed rival capacity carries over between quarters.
  const response = Math.trunc((s.buyers - volume - referenceGap) / 2);
  const loyalty = !s.demand ? 0 : served >= s.demand * 0.6 ? 1 : served < s.demand * 0.4 ? -1 : 0;
  const nextRivals = clamp(s.rivalCapacity + response, 4, 24);
  return {
    buyers: s.buyers,
    rivals: s.rivals,
    offered,
    served,
    volume,
    price,
    floor,
    slope,
    utilization: offered ? served / offered : 0,
    nextRivals,
    demandShock: s.demandShock,
    rivalShock: s.rivalShock,
    rivalCapacity: s.rivalCapacity,
    referencePrice,
    response,
    baseBuyers: initialBuyers,
    trend: s.trend,
    reputation: s.reputation,
    referrals: s.referrals,
    nextReputation: clamp(s.reputation + loyalty, -2, 2),
  };
}

function openQuarter(s, market, offer) {
  const [name, shock, rivalShock, power, training] = market;
  s.market = name;
  s.power = power;
  s.training = training;
  s.trend = Math.floor((s.turn - 1) / 2);
  s.referrals = count(s, "sales") * 3;
  s.demandShock = shock;
  s.rivalShock = rivalShock;
  s.buyers = initialBuyers + s.trend + shock + s.reputation + s.referrals;
  s.rivals = Math.min(s.buyers, s.rivalCapacity + rivalShock);
  s.demand = s.buyers - s.rivals;
  s.price = clearMarket(s, referenceVolume - initialRivals).price;
  s.capex = 14 - 5 * count(s, "hardware");
  if (training > 1) s.log.push("New methods boost training by 40% this quarter.");
  if (power === 0.95) s.log.push("Power costs $0.95M per active cluster this quarter.");
  s.deal = null;
  if (!offer) return;
  const [firm, sector, cost, stake, risk, multiple, dilution, hold, perk] = offer;
  const exit = s.turn + hold;
  s.deal = {
    name: firm,
    sector,
    cost,
    stake,
    risk,
    multiple,
    dilution,
    exit,
    perk,
    valuation: money((cost * 100) / stake),
    description: sector + (hold > 1 ? " · " + perks[perk] + " until exit" : " · Exits next quarter"),
  };
}

// The base deal multiple assumes Q1 market conditions. Half of exit value
// tracks one operating index. Limit exposure to ±30% for a single quarter.
function exitQuote(firm, s, market) {
  const { price, volume } = market;
  const index = {
    Hosting: (price - s.power) / (referencePrice - 0.3),
    Cloud: (price - s.power) / (referencePrice - 0.3),
    Chips: market.rivals / initialRivals,
    Agents: referencePrice / price,
    Vision: referencePrice / price,
    Retail: volume / referenceVolume,
    Payments: volume / referenceVolume,
    Data: (s.training * volume) / referenceVolume,
  }[firm.sector];
  const factor = hundredths(clamp((1 + index) / 2, 0.7, 1.3));
  const stake =
    s.turn === firm.invested + 1 ? hundredths(firm.stake * (1 - firm.dilution / 100)) : firm.stake;
  const payout = money((firm.valuation * firm.multiple * factor * stake) / 100);
  return { name: firm.name, sector: firm.sector, index, factor, stake, risk: firm.risk, payout };
}

function forecast(s, { serve = 0, train = 0, research = 0, buy = 0, fund = false } = {}) {
  const used = serve + train + research;
  let error = "";
  if (s.done) error = "Start another fund to play again.";
  else if (
    ![serve, train, research].every((n) => Number.isSafeInteger(n) && n >= 0) ||
    ![0, 1].includes(buy) ||
    typeof fund !== "boolean"
  )
    error = "Use whole clusters and at most one capacity order.";
  else if (used > s.capacity) error = "Free up " + (used - s.capacity) + " clusters.";
  else if (buy && s.turn + s.lag > s.turns) error = "New clusters would arrive after Q12.";
  else if (fund && !s.deal) error = "No open investment this quarter.";
  if (error)
    return {
      valid: false,
      error,
      served: 0,
      revenue: 0,
      cost: 0,
      net: 0,
      cash: s.cash,
      agi: s.agi,
      efficiency: s.efficiency,
    };

  const upfront = s.capex * buy + (fund ? s.deal.cost : 0);
  if (upfront > s.cash) error = "Need $" + money(upfront - s.cash) + "M more upfront.";
  const marketDetail = clearMarket(s, Math.floor(serve * s.efficiency + 1e-8));
  const { served, price } = marketDetail;
  const revenue = money(served * price);
  const exits = s.portfolio.filter((f) => f.exit === s.turn).map((f) => exitQuote(f, s, marketDetail));
  // Depreciation and staffing continue on idle clusters. Cutting active load
  // reduces power consumption but can cost repeat customers next quarter.
  const costDetail = {
    fixed: 3,
    maintenance: 0.2 * s.capacity,
    power: used * s.power,
    training: 0.4 * train,
    savings: 2 * count(s, "power"),
    capex: s.capex * buy,
    investment: fund ? s.deal.cost : 0,
  };
  const { fixed, maintenance, power, training, savings } = costDetail;
  const burn = money(Math.max(0, fixed + maintenance + power + training - savings));
  const cost = money(upfront + burn);
  const net = money(revenue - cost);
  const progress = 0.88 * train * s.efficiency * s.training * (1 + 0.2 * count(s, "training"));
  const gain = (0.04 * research * (1 + 0.5 * count(s, "research"))) / s.efficiency;
  return {
    valid: !error,
    error,
    revenue,
    cost,
    net,
    served,
    price,
    marketDetail,
    exits,
    costDetail,
    researchGain: gain,
    trainingGain: progress,
    burn,
    cash: money(s.cash + net),
    agi: Math.min(100, money(s.agi + progress)),
    efficiency: hundredths(s.efficiency + gain),
  };
}

export function createEconomy(seed = Math.floor(Math.random() * 2 ** 32)) {
  // Pre-draw the scenario so a preview, passing on a deal or changing the
  // allocation can never reroll exit odds or alter the order of market shocks.
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  const schedule = [markets[0]];
  const outcomes = Array.from({ length: quarters }, random);
  while (schedule.length < quarters) {
    const pool = markets.slice(1);
    while (pool.length && schedule.length < quarters) {
      const i = Math.floor(random() * pool.length);
      schedule.push(pool.splice(i, 1)[0]);
    }
  }
  let state = {
    turn: 1,
    turns: quarters,
    cash: 45,
    capacity: 10,
    units: 4,
    lag: 2,
    agi: 0,
    efficiency: 1,
    reputation: 0,
    rivalCapacity: initialRivals,
    portfolio: [],
    orders: [],
    wins: 0,
    returns: 0,
    done: false,
    won: false,
    reward: 0,
    reason: "",
    log: ["Meet demand to earn repeat contracts. Research boosts future service and training."],
  };
  openQuarter(state, schedule[0], startups[0]);

  function advance(plan = {}) {
    const next = forecast(state, plan);
    if (!next.valid) return state;
    const s = {
      ...state,
      cash: next.cash,
      agi: next.agi,
      efficiency: next.efficiency,
      portfolio: [],
      orders: [...state.orders],
      log: [],
    };
    const turn = s.turn;
    s.rivalCapacity = next.marketDetail.nextRivals;
    s.reputation = next.marketDetail.nextReputation;
    if (plan.buy) {
      s.orders.push({ turn: turn + s.lag, units: s.units });
      s.log.push("Ordered " + s.units + " clusters for Q" + (turn + s.lag) + ".");
    }
    if (plan.fund) {
      s.portfolio.push({ ...s.deal, invested: turn });
      s.log.push(s.deal.name + " funded for " + s.deal.stake + "% ownership.");
    }
    // Each subsequent round creates new shares. The same stake reduction
    // applies once, even for a one-quarter bridge deal closing immediately.
    for (const holding of state.portfolio) {
      const firm = { ...holding };
      if (turn === firm.invested + 1) {
        firm.stake = hundredths(firm.stake * (1 - firm.dilution / 100));
        if (turn < firm.exit) s.log.push(firm.name + " diluted to " + firm.stake + "%.");
      }
      if (turn < firm.exit) {
        s.portfolio.push(firm);
        continue;
      }
      const failed = outcomes[firm.invested - 1] * 100 < firm.risk;
      const quote = next.exits.find((exit) => exit.name === firm.name);
      const payout = failed ? 0 : quote.payout;
      s.cash = money(s.cash + payout);
      s.returns = money(s.returns + payout);
      if (payout > firm.cost) s.wins++;
      s.log.push(
        failed
          ? firm.name + " failed. Investment written off."
          : firm.name +
              " exited. Your " +
              firm.stake +
              "% paid $" +
              payout +
              "M at " +
              quote.factor +
              "× sector value.",
      );
    }

    s.deal = null;
    if (s.cash < 0) s.reason = "The fund ran out of cash.";
    else if (s.agi >= 100 && s.wins > 0) {
      s.won = true;
      s.reward = ventureReward;
      s.reason = "You reached AGI and closed a profitable exit.";
    } else if (turn === quarters) {
      s.reason =
        s.agi < 100
          ? "The fund closed before training reached AGI."
          : "You reached AGI but needed a profitable exit.";
    }
    s.done = Boolean(s.reason);
    if (!s.done) {
      s.turn++;
      s.orders = s.orders.filter((order) => {
        if (order.turn !== s.turn) return true;
        s.capacity += order.units;
        s.log.push(order.units + " new clusters online.");
        return false;
      });
      openQuarter(s, schedule[s.turn - 1], startups[s.turn - 1]);
    }
    if (!s.log.length)
      s.log.push("Q" + turn + " served " + next.served + " of " + state.demand + " contracts.");
    state = s;
    return state;
  }
  return {
    get state() {
      return state;
    },
    preview: (plan) => forecast(state, plan),
    advance,
  };
}
