// Real SOL-USD prices from Coinbase's public market data. No key and no server needed.
(function (root) {
  const REST = "https://api.exchange.coinbase.com/products/SOL-USD/candles";
  const WS = "wss://ws-feed.exchange.coinbase.com";
  const PAGE = 300, HOUR = 3600;
  const nowS = () => Date.now() / 1000;
  const wait = ms => new Promise(r => setTimeout(r, ms));

  async function page(from, to, step) {
    const iso = t => new Date(t * 1000).toISOString();
    const q = `granularity=${step}&start=${iso(from)}&end=${iso(to)}`;
    for (let i = 0; ; i++) {
      try {
        const r = await fetch(`${REST}?${q}`, { cache: "no-store" });
        if (!r.ok) throw new Error("HTTP " + r.status);
        return (await r.json()).map(([t, low, high, open, close, v]) => ({ t, low, high, open, close, v }));
      } catch (e) { if (i === 3) throw e; await wait(600 * 2 ** i); }
    }
  }

  async function candles(from, step) {
    const all = [], end = nowS();
    for (let a = Math.floor(from / step) * step; a <= end; a += PAGE * step) all.push([a, Math.min(a + (PAGE - 1) * step, end)]);
    const out = [];
    for (let i = 0; i < all.length; i += 4) out.push(...(await Promise.all(all.slice(i, i + 4).map(([a, b]) => page(a, b, step)))).flat());
    return out.sort((x, y) => x.t - y.t);
  }

  function create(start, onChange) {
    const hours = new Map();
    const feed = { list: [], at: 0 };
    const rebuild = () => { feed.list = [...hours.values()].sort((a, b) => a.t - b.t); };

    function tick(price, t) {
      if (!hours.size || !(price > 0)) return;
      const h = Math.floor(t / HOUR) * HOUR, c = hours.get(h);
      if (c) { c.close = price; c.high = Math.max(c.high, price); c.low = Math.min(c.low, price); }
      else { hours.set(h, { t: h, open: price, high: price, low: price, close: price }); rebuild(); }
      feed.at = Date.now(); feed.onPrice?.(price);
    }

    // Candles are the record; live ticks only fill in what has happened since.
    async function refresh(from) {
      const got = await candles(from, HOUR), live = Date.now() - feed.at < 15000;
      for (const c of got) {
        const was = hours.get(c.t);
        if (was && live && c.t + HOUR > nowS()) {
          c.high = Math.max(c.high, was.high); c.low = Math.min(c.low, was.low); c.close = was.close;
        }
        hours.set(c.t, c);
      }
      rebuild();
      if (!live && got.length) feed.at = Date.now();
      onChange();
    }

    function connect() {
      const ws = new WebSocket(WS);
      let last = Date.now();
      const dog = setInterval(() => { if (Date.now() - last > 30000) ws.close(); }, 5000);
      ws.onopen = () => ws.send(JSON.stringify({ type: "subscribe", product_ids: ["SOL-USD"], channels: ["ticker", "matches"] }));
      ws.onmessage = e => {
        last = Date.now();
        const m = JSON.parse(e.data);
        // side is the resting order, so a trade against a "sell" is someone buying
        if (m.type === "match") feed.onTrade?.(+m.price, +m.size, m.side === "sell", Date.parse(m.time));
        if (m.type === "ticker") tick(+m.price, Date.parse(m.time) / 1000);
      };
      ws.onclose = () => { clearInterval(dog); setTimeout(connect, 3000); };
    }

    feed.start = async () => {
      for (;;) { try { await refresh(start); break; } catch { onChange("down"); await wait(5000); } }
      connect();
      setInterval(() => refresh(nowS() - 6 * HOUR).catch(() => {}), 60000);
      // After sleep or a hidden tab, more than six hours may be missing.
      document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(feed.list.at(-1).t).catch(() => {}); });
    };
    return feed;
  }

  root.Feed = { create, candles };
})(this);
