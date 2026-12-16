import { expect, test } from "bun:test";
import { createEconomy } from "../deck/georgian-economy.js";
import { firmIcon } from "../deck/georgian-identities.js";
import { portfolio } from "../deck/georgian-portfolio.js";
import { ventureReward } from "../deck/venture-reward.js";

test("preview is repeatable and expenses include orders, equity, idle overhead and active power", () => {
  const game = createEconomy(42);
  const plan = { serve: 6, research: 2, train: 2, buy: 1, fund: true };
  const first = game.state;
  const preview = game.preview(plan);
  expect(preview).toMatchObject({
    valid: true,
    revenue: 12,
    cost: 30.8,
    net: -18.8,
    cash: 26.2,
    efficiency: 1.08,
    agi: 1.8,
  });
  expect(game.preview(plan)).toEqual(preview);
  expect(game.preview({}).burn).toBe(5);
  expect(game.state).toBe(first);
  const second = game.advance(plan);
  expect(second.cash).toBe(preview.cash);
  expect(second.efficiency).toBe(preview.efficiency);
  expect(second.agi).toBe(preview.agi);
  expect(second.capacity).toBe(10);
  expect(second.orders).toEqual([{ turn: 3, units: 4 }]);
  expect(second.portfolio[0].stake).toBe(20);
  const third = game.advance({ serve: 6, buy: 1 });
  expect(third.capacity).toBe(14);
  expect(third.orders).toEqual([{ turn: 4, units: 4 }]);
  expect(third.portfolio[0].stake).toBe(18);
  expect(second.portfolio[0].stake).toBe(20);
  const fourth = game.advance({ serve: 6 });
  expect(fourth.capacity).toBe(18);
  expect(fourth.orders).toEqual([]);
  const beforeExit = game.preview({ serve: 6 }).cash;
  const fifth = game.advance({ serve: 6 });
  expect(fifth.wins).toBe(1);
  expect(fifth.portfolio).toEqual([]);
  // $40M post-money × 1.75 exit multiple × 0.94 hosting index factor × 18% ownership.
  expect(fifth.returns).toBe(11.8);
  expect(fifth.cash - beforeExit).toBeCloseTo(11.8);
  expect(game.advance({ serve: 6 }).returns).toBe(11.8);
});

test("power costs at half-tenths round up in the quote and settlement", () => {
  const game = createEconomy(15);
  const opening = game.advance({ serve: 6 });
  expect(opening.power).toBe(0.95);
  const plan = { serve: 7 };
  const quote = game.preview(plan);
  // Fixed costs of $5M plus seven clusters at $0.95M = $11.65M.
  expect(quote.burn).toBe(11.7);
  expect(game.advance(plan).cash).toBeCloseTo(opening.cash + quote.revenue - 11.7);
});

test("illegal plans never consume a quarter or borrow against unearned contracts", () => {
  const g = createEconomy(42);
  const reject = (plan) => {
    const before = g.state;
    expect(g.preview(plan).valid).toBe(false);
    expect(g.advance(plan)).toBe(before);
  };
  for (const plan of [
    { serve: -1 },
    { train: NaN },
    { research: 1.5 },
    { buy: -1 },
    { serve: 7, train: 4 },
    { fund: "yes" },
    { buy: 2 },
  ])
    reject(plan);
  g.advance({ fund: true, buy: 1 });
  reject({ serve: 9, buy: 1, fund: true });
  while (g.state.turn < 11 && !g.state.done) g.advance({ serve: 9 });
  expect(g.state.turn).toBe(11);
  reject({ buy: 1 });
  g.advance({ serve: 9 });
  reject({ fund: true });
});

test("risk is seeded, cannot be rerolled by previews, and can wipe out invested capital", () => {
  function venture(seed, previews) {
    const g = createEconomy(seed);
    g.advance({ serve: 6 });
    for (let i = 0; i < previews; i++) g.preview({ fund: true });
    g.advance({ serve: 6, fund: true });
    const boosted = g.preview({ train: 4 });
    expect(boosted.agi).toBeCloseTo(Math.round(4 * 0.88 * g.state.training * 1.2 * 10) / 10);
    for (let i = 0; i < 3; i++) g.advance({ serve: 6 });
    return g.state;
  }
  const failure = venture(42, 0);
  expect(venture(42, 50)).toEqual(failure);
  expect(failure).toMatchObject({ wins: 0, returns: 0, portfolio: [] });
  expect(venture(1, 0)).toMatchObject({ wins: 1, returns: 49.9, portfolio: [] });
});

test("service, research and investment decisions change the next quarter's opportunities", () => {
  const a = createEconomy(42),
    b = createEconomy(42);
  a.advance({ serve: 6, research: 4 });
  b.advance({ serve: 1, research: 0 });
  expect(a.state.market).toBe(b.state.market);
  expect(a.state.demand).toBeGreaterThan(b.state.demand);
  expect(a.preview({ train: 3 }).agi).toBeGreaterThan(b.preview({ train: 3 }).agi);
  a.advance({ serve: 7 });
  b.advance({ serve: 7 });
  expect(a.preview({ serve: 7 }).served).toBeGreaterThan(b.preview({ serve: 7 }).served);
  a.advance({ fund: true });
  b.advance({});
  expect(a.state.capex).toBe(b.state.capex - 5);
});

function run(seed, choose) {
  const g = createEconomy(seed);
  for (let i = 0; i < 12 && !g.state.done; i++) {
    const plan = choose(g.state);
    expect(g.preview(plan).valid).toBe(true);
    g.advance(plan);
  }
  expect(g.state.done).toBe(true);
  expect(g.advance({})).toBe(g.state);
  return g.state;
}

function scale(s, research = 2) {
  if (s.turn > 3) research = 0;
  return {
    serve: 6,
    train: s.capacity - 6 - research,
    research,
    buy: Number(s.turn <= 2),
    fund: s.turn === 1,
  };
}

test("an early research and capacity plan can win garage credits before Q12", () => {
  const result = run(42, scale);
  expect(result).toMatchObject({ won: true, wins: 1, agi: 100, cash: 17, turn: 10, reward: ventureReward });
  expect(run(42, (s) => scale(s, 0)).reward).toBe(0);
});

test("a fund can fail by running out of cash, neglecting AGI, or skipping exits", () => {
  const bankrupt = run(17, (s) => ({ train: s.capacity }));
  expect(bankrupt.cash).toBeLessThan(0);
  const investor = run(42, (s) => ({ serve: 8, fund: s.turn === 1 }));
  expect(investor.wins).toBe(1);
  expect(investor.agi).toBe(0);
  const lab = run(42, (s) => ({ ...scale(s), serve: 7, train: scale(s).train - 1, fund: false }));
  expect(lab.agi).toBe(100);
  expect(lab.wins).toBe(0);
  for (const result of [bankrupt, investor, lab]) {
    expect(result.reward).toBe(0);
    expect(result.won).toBe(false);
    expect(result.reason).not.toBe("");
  }
});

test("a clearing price balances the buyer curve and all suppliers, including unused supply", () => {
  const g = createEconomy(42);
  for (let serve = 0; serve <= 10; serve++) {
    const p = g.preview({ serve });
    const m = p.marketDetail;
    expect(m).toMatchObject({ baseBuyers: 22, buyers: 22, rivals: 12, volume: 12 + serve });
    // The demand curve Q(P) = 22 − 5(P − 1.2) intersects aggregate supply.
    expect(22 - 5 * (p.price - 1.2)).toBeCloseTo(m.volume);
    expect(p.revenue).toBeCloseTo(serve * p.price);
  }
  expect(g.preview({ serve: 8 }).revenue).toBeGreaterThan(g.preview({ serve: 10 }).revenue);
  g.advance({ serve: 6, research: 4 });
  const saturated = g.preview({ serve: 10 });
  expect(saturated.marketDetail).toMatchObject({ offered: 11, served: 9, volume: 23, price: 1.2 });
  expect(saturated.revenue).toBe(10.8);
});

test("rival investment responds to prices, independently of temporary shocks and reputation", () => {
  const scarce = createEconomy(42);
  const abundant = createEconomy(42);
  const high = scarce.preview({ serve: 6 });
  const low = abundant.preview({ serve: 10 });
  expect(high.marketDetail.nextRivals).toBe(12);
  expect(low.marketDetail.nextRivals).toBe(10);
  const a = scarce.advance({ serve: 6 });
  const b = abundant.advance({ serve: 10 });
  expect(a.reputation).toBe(b.reputation);
  expect(a.reputation).toBe(high.marketDetail.nextReputation);
  expect(a.rivalShock).toBe(2);
  expect(a.rivals).toBe(14);
  expect(b.rivals).toBe(12);
  expect(a.buyers).toBe(b.buyers);
  expect(a.demand).toBe(b.demand - 2);
  expect(scarce.preview({ serve: 6 }).price).toBe(1.8);
  expect(abundant.preview({ serve: 6 }).price).toBe(2.2);
});

test("cash, raw research and training gains reconcile to the quarter and discounted hosting exit", () => {
  const g = createEconomy(42);
  const p = g.preview(scale(g.state));
  expect(p.costDetail).toEqual({
    fixed: 3,
    maintenance: 2,
    power: 3,
    training: 0.8,
    savings: 0,
    capex: 14,
    investment: 8,
  });
  expect(p.researchGain).toBe(0.08);
  expect(p.trainingGain).toBe(1.76);
  for (let i = 0; i < 3; i++) {
    const plan = scale(g.state);
    const quote = g.preview(plan);
    const c = quote.costDetail;
    const burn = c.fixed + c.maintenance + c.power + c.training - c.savings;
    expect(quote.cost).toBe(Math.round((burn + c.capex + c.investment) * 10) / 10);
    expect(g.advance(plan).cash).toBe(quote.cash);
  }
  const plan = scale(g.state);
  const quote = g.preview(plan);
  expect(quote.price).toBe(1.6);
  // Hosting margin falls from 1.70 to 1.30. Half exposure gives 0.88235… → 0.88.
  expect(quote.exits).toEqual([
    {
      name: "Pine Relay",
      sector: "Hosting",
      stake: 18,
      factor: 0.88,
      risk: 0,
      index: (1.6 - 0.3) / 1.7,
      payout: 11.1,
    },
  ]);
  expect(g.preview({ serve: 4 }).exits[0].payout).toBeGreaterThan(11.1);
  expect(g.advance(plan).cash).toBeCloseTo(quote.cash + 11.1);
});

test("Compute Rush pitches have unique marks distinct from the real portfolio", () => {
  const game = createEconomy(42);
  const marks = new Set();
  for (let i = 0; i < game.state.turns && !game.state.done; i++) {
    const pitch = game.state.deal;
    if (pitch) {
      const svg = firmIcon(pitch.name);
      expect(svg).toContain("<svg");
      expect(marks.has(svg)).toBe(false);
      marks.add(svg);
    }
    game.advance({ serve: 8 });
  }
  expect(marks.size).toBe(11);
  for (const { name } of portfolio) expect(firmIcon(name)).toBe("");
});
