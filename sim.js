// Replays Margin's rules over real SOL prices. The prices are real; the trades,
// creator fees and coin are simulated, and nothing here touches a market.
// replay() is a pure function of the candles, so every visitor sees the same trades.
(function (root) {
  const RULES = {
    leverage: 10,
    takeProfit: 0.05,    // close when SOL is this far above entry
    maintenance: 0.01,   // liquidated when this share of the position's size is left
    tradeFee: 0.0006,    // of position size, charged on open and on close
    stakeShare: 0.5,     // share of the wallet staked on each trade
    minStake: 200,
  };
  const START = Date.UTC(2026, 11, 1) / 1000;  // first trade; moving it changes the whole history
  const FEES_PER_DAY = 1500;                   // assumed creator fees, USD
  const FIRST_FEES = 600;                      // assumed wallet at the start, USD
  const COIN_CAP = 180000;                     // assumed market cap of the coin, USD
  const SUPPLY = 1e9;
  const HOUR = 3600;

  function levels(entry) {
    return {
      tp: entry * (1 + RULES.takeProfit),
      liq: entry * (1 - 1 / RULES.leverage + RULES.maintenance),
    };
  }

  // Profit after both trading fees, never worse than losing the whole stake.
  function pnlAt(stake, entry, price) {
    const size = stake * RULES.leverage;
    const gross = size * (price / entry - 1);
    const fees = size * RULES.tradeFee * (1 + price / entry);
    return Math.max(-stake, gross - fees);
  }

  // candles: [{ t, open, high, low, close }] by hour, oldest first. now: unix seconds.
  // Trades open at the start of an hour. If one hour reaches both lines, the order
  // is unknown, so it counts as a liquidation.
  function replay(candles, now) {
    let wallet = FIRST_FEES, fees = FIRST_FEES, paidTo = START;
    let supply = SUPPLY, burnedUsd = 0, lostUsd = 0, pos = null;
    const closed = [];
    const collect = t => {
      const f = Math.max(0, t - paidTo) / 86400 * FEES_PER_DAY;
      paidTo = Math.max(paidTo, t); wallet += f; fees += f;
    };
    for (const c of candles) {
      if (c.t < START) continue;
      collect(c.t);
      const stake = wallet * RULES.stakeShare;
      if (!pos && stake >= RULES.minStake) {
        wallet -= stake;
        pos = { n: closed.length + 1, entry: c.open, stake, openedAt: c.t, ...levels(c.open) };
      }
      if (!pos) continue;
      const kind = c.low <= pos.liq ? "loss" : c.high >= pos.tp ? "win" : null;
      if (!kind) continue;
      const won = kind === "win", pnl = won ? pnlAt(pos.stake, pos.entry, pos.tp) : -pos.stake;
      const coins = won ? pnl / (COIN_CAP / supply) : 0;
      if (won) { wallet += pos.stake; burnedUsd += pnl; supply -= coins; } else lostUsd += pos.stake;
      closed.unshift({ n: pos.n, kind, entry: pos.entry, exit: won ? pos.tp : pos.liq, stake: pos.stake,
        pnl, coins, openedAt: pos.openedAt, closedAt: Math.min(c.t + HOUR, now) });
      pos = null;
    }
    collect(now);
    const price = candles.length ? candles[candles.length - 1].close : 0;
    return { price, wallet, fees, supply, burnedUsd, lostUsd, pos, closed,
      pnl: pos ? pnlAt(pos.stake, pos.entry, price) : 0 };
  }

  const api = { replay, levels, pnlAt, RULES, SUPPLY, COIN_CAP, START, HOUR };
  if (typeof module !== "undefined") module.exports = api; else root.Sim = api;
})(this);
