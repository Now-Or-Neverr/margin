// Live streams from public exchange feeds, opened by the visitor's browser. No keys, no server.
// Everything arrives as three things: a price on an exchange, a trade, or a liquidation.
const Live = (() => {
  const hear = { price: [], trade: [], liq: [], slot: [] }, px = {}, count = {}, seconds = [];
  const say = (k, ...a) => { for (const f of hear[k]) f(...a); };
  let tally = 0;
  const hit = name => { tally++; count[name] = (count[name] || 0) + 1; };
  const price = (name, v, more) => { if (!(v > 0)) return; const p = px[name] || (px[name] = {}); p.was = p.px; p.px = v; p.t = Date.now(); Object.assign(p, more); say("price", name, v, p); };
  const trade = (name, v, size, buy, t = Date.now()) => { if (v > 0 && size > 0) say("trade", name, v, size, buy, t); };
  setInterval(() => { seconds.push(tally); tally = 0; if (seconds.length > 90) seconds.shift(); }, 1000);

  // Keeps one stream open: reconnects with growing pauses, and drops a line that has gone quiet.
  const state = {};
  function open(name, url, hello, on, { ping, quiet = 60000 } = {}) {
    let tries = 0;
    (function go() {
      let last = Date.now(), ws; try { ws = new WebSocket(url); } catch { return; }
      const dog = setInterval(() => { if (Date.now() - last > quiet) ws.close(); else if (ping && ws.readyState === 1) ws.send(ping()); }, 15000);
      ws.onopen = () => { for (const h of [].concat(hello || [])) ws.send(JSON.stringify(h)); };
      ws.onmessage = e => { last = Date.now(); let m; try { m = JSON.parse(e.data); } catch { return; } tries = 0; try { if (on(m, ws) !== false) { hit(name); state[name] = { ok: last }; } } catch { /* one odd message is not worth dropping the line */ } };
      ws.onclose = () => { clearInterval(dog); state[name] = { ...state[name], bad: Date.now() }; setTimeout(go, Math.min(60000, 2000 * 2 ** tries++)); };
    })();
  }

  // ---------- Coinbase's whole order book, kept up to date in place ----------
  const book = { bid: new Map(), ask: new Map(), ready: false };
  function bookStream() {
    open("Coinbase", "wss://ws-feed.exchange.coinbase.com", { type: "subscribe", product_ids: ["SOL-USD"], channels: ["level2_batch"] }, m => {
      if (m.type === "snapshot") { book.bid = new Map(m.bids.map(([p, s]) => [+p, +s])); book.ask = new Map(m.asks.map(([p, s]) => [+p, +s])); book.ready = true; }
      else if (m.type === "l2update") for (const [side, p, s] of m.changes) { const b = side === "buy" ? book.bid : book.ask; if (+s) b.set(+p, +s); else b.delete(+p); }
      else return false;
    });
  }
  // Dollars of resting orders in n equal price steps from lo to hi, with the best prices.
  function bins(lo, hi, n) {
    if (!book.ready) return null;
    const bid = new Float64Array(n), ask = new Float64Array(n), k = n / (hi - lo); let top = 0, low = Infinity;
    for (const [p, s] of book.bid) { if (p > top) top = p; if (p >= lo && p < hi) bid[Math.floor((p - lo) * k)] += p * s; }
    for (const [p, s] of book.ask) { if (p < low) low = p; if (p >= lo && p < hi) ask[Math.floor((p - lo) * k)] += p * s; }
    return { bid, ask, mid: (top + low) / 2, gap: low - top };
  }

  // ---------- every other exchange ----------
  function exchanges() {
    open("Kraken", "wss://ws.kraken.com/v2", ["ticker", "trade"].map(channel => ({ method: "subscribe", params: { channel, symbol: ["SOL/USD"], ...(channel === "ticker" ? { event_trigger: "bbo" } : { snapshot: false }) } })), m => {
      if (m.channel === "ticker") { const d = m.data[0]; price("Kraken", (d.bid + d.ask) / 2); } else if (m.channel === "trade") for (const d of m.data) trade("Kraken", d.price, d.qty, d.side === "buy", Date.parse(d.timestamp)); else return false;
    });
    open("Bitstamp", "wss://ws.bitstamp.net", { event: "bts:subscribe", data: { channel: "live_trades_solusd" } }, m => {
      if (m.event !== "trade") return false; price("Bitstamp", m.data.price); trade("Bitstamp", m.data.price, m.data.amount, m.data.type === 0, m.data.microtimestamp / 1000);
    }, { ping: () => '{"event":"bts:heartbeat"}' });
    const gem = {};
    open("Gemini", "wss://api.gemini.com/v1/marketdata/SOLUSD?top_of_book=true&bids=true&offers=true&trades=true", null, m => {
      if (!m.events) return false;
      for (const e of m.events) { if (e.type === "change") gem[e.side] = +e.price; if (e.type === "trade") trade("Gemini", +e.price, +e.amount, e.makerSide === "ask", m.timestampms); }
      if (gem.bid && gem.ask) price("Gemini", (gem.bid + gem.ask) / 2);
    });
    open("Binance", "wss://data-stream.binance.vision/stream?streams=solusdt@trade/solusdt@bookTicker", null, ({ stream, data: d }) => {
      if (stream?.endsWith("bookTicker")) price("Binance", (+d.b + +d.a) / 2); else if (d?.e === "trade") trade("Binance", +d.p, +d.q, !d.m, d.T); else return false;
    });
    open("OKX", "wss://ws.okx.com/ws/v5/public", { op: "subscribe", args: [{ channel: "tickers", instId: "SOL-USDT-SWAP" }, { channel: "trades", instId: "SOL-USDT-SWAP" }, { channel: "liquidation-orders", instType: "SWAP" }] }, m => {
      if (!m.data) return false; const c = m.arg.channel;
      for (const d of m.data) {
        if (c === "tickers") price("OKX", (+d.bidPx + +d.askPx) / 2);
        if (c === "trades") trade("OKX", +d.px, +d.sz, d.side === "buy", +d.ts);
        if (c === "liquidation-orders" && d.instFamily === "SOL-USDT") for (const l of d.details) say("liq", "OKX", +l.bkPx, +l.sz, l.posSide === "long" || (l.posSide === "net" && l.side === "sell"), +l.ts);
      }
    }, { ping: () => "ping" });
    open("Bybit", "wss://stream.bybit.com/v5/public/linear", { op: "subscribe", args: ["tickers.SOLUSDT", "publicTrade.SOLUSDT", "allLiquidation.SOLUSDT"] }, m => {
      if (!m.topic) return false; const d = m.data;
      if (m.topic.startsWith("tickers")) { const p = px.Bybit || {}, b = +(d.bid1Price || p.b), a = +(d.ask1Price || p.a), more = { b, a }; if (d.turnover24h) more.vol = +d.turnover24h; if (d.singleOpenInterestValue) more.oi = +d.singleOpenInterestValue; /* openInterestValue counts both sides */ if (d.fundingRate) more.rate = +d.fundingRate; if (d.fundingIntervalHour) more.hours = +d.fundingIntervalHour; price("Bybit", (a + b) / 2, more); }
      else if (m.topic.startsWith("publicTrade")) for (const t of d) trade("Bybit", +t.p, +t.v, t.S === "Buy", t.T);
      else for (const l of d) say("liq", "Bybit", +l.p, +l.v, l.S === "Buy", l.T);
    }, { ping: () => '{"op":"ping"}' });
    open("Bitget", "wss://ws.bitget.com/v2/ws/public", { op: "subscribe", args: ["ticker", "trade"].map(channel => ({ instType: "USDT-FUTURES", channel, instId: "SOLUSDT" })) }, m => {
      if (!m.data) return false;
      if (m.arg.channel === "ticker") price("Bitget", (+m.data[0].bidPr + +m.data[0].askPr) / 2);
      else if (m.action === "update") for (const t of m.data) trade("Bitget", +t.price, +t.size, t.side === "buy", +t.ts); // the first message is old trades
    }, { ping: () => "ping" });
    open("Gate", "wss://fx-ws.gateio.ws/v4/ws/usdt", ["futures.book_ticker", "futures.trades"].map(channel => ({ time: Math.floor(Date.now() / 1000), channel, event: "subscribe", payload: ["SOL_USDT"] })), m => {
      if (m.event !== "update") return false;
      if (m.channel === "futures.book_ticker") price("Gate", (+m.result.b + +m.result.a) / 2); else for (const t of m.result) trade("Gate", +t.price, Math.abs(t.size), t.size > 0, t.create_time_ms); // one contract is 1 SOL
    });
  }

  // ---------- buy orders on eight exchanges, to see what selling would cost ----------
  const rung = {};
  const full = (name, bids, asks) => { rung[name] = { bid: new Map(bids.map(([p, s]) => [+p, +s])), ask: new Map(asks.map(([p, s]) => [+p, +s])), t: Date.now() }; };
  const patch = (name, bids, asks) => { const r = rung[name]; if (!r) return; r.t = Date.now(); for (const [m, l] of [[r.bid, bids], [r.ask, asks]]) for (const [p, s] of l) if (+s) m.set(+p, +s); else m.delete(+p); };
  function ladders() {
    const kr = l => (l || []).map(x => [x.price, x.qty]), ga = l => l.map(x => [x.p, x.s]);
    open("Kraken", "wss://ws.kraken.com/v2", { method: "subscribe", params: { channel: "book", symbol: ["SOL/USD"], depth: 100 } }, m => {
      if (m.channel !== "book") return false; const d = m.data[0]; (m.type === "snapshot" ? full : patch)("Kraken", kr(d.bids), kr(d.asks));
      // Kraken leaves dropping levels past the hundredth to us
      const r = rung.Kraken; if (r) for (const [k, dir] of [["bid", -1], ["ask", 1]]) if (r[k].size > 130) r[k] = new Map([...r[k]].sort((a, b) => (a[0] - b[0]) * dir).slice(0, 100));
    });
    open("Binance", "wss://data-stream.binance.vision/ws/solusdt@depth20", null, m => { if (!m.bids) return false; full("Binance", m.bids, m.asks); });
    open("OKX", "wss://ws.okx.com/ws/v5/public", { op: "subscribe", args: [{ channel: "books", instId: "SOL-USDT-SWAP" }] }, m => { if (!m.data) return false; for (const d of m.data) (m.action === "snapshot" ? full : patch)("OKX", d.bids, d.asks); }, { ping: () => "ping" });
    open("Bybit", "wss://stream.bybit.com/v5/public/linear", { op: "subscribe", args: ["orderbook.200.SOLUSDT"] }, m => { if (!m.topic) return false; (m.type === "snapshot" ? full : patch)("Bybit", m.data.b, m.data.a); }, { ping: () => '{"op":"ping"}' });
    open("Bitget", "wss://ws.bitget.com/v2/ws/public", { op: "subscribe", args: [{ instType: "USDT-FUTURES", channel: "books", instId: "SOLUSDT" }] }, m => { if (!m.data) return false; (m.action === "snapshot" ? full : patch)("Bitget", m.data[0].bids, m.data[0].asks); }, { ping: () => "ping" });
    open("Gate", "wss://fx-ws.gateio.ws/v4/ws/usdt", { time: Math.floor(Date.now() / 1000), channel: "futures.order_book", event: "subscribe", payload: ["SOL_USDT", "20", "0"] }, m => { if (m.event !== "all") return false; full("Gate", ga(m.result.bids), ga(m.result.asks)); });
  }
  // Sells usd worth into an exchange's buy orders: what it costs against the middle price, and how many price levels it uses.
  function sell(name, usd) {
    const r = name === "Coinbase" ? book.ready && { bid: book.bid, ask: book.ask, t: Date.now() } : rung[name]; if (!r || Date.now() - r.t > 30000) return null;
    let low = Infinity, top = 0; for (const p of r.ask.keys()) if (p < low) low = p; for (const p of r.bid.keys()) if (p > top) top = p; if (!top || low === Infinity) return null;
    const mid = (top + low) / 2, list = [...r.bid].filter(([p]) => p > mid * 0.97).sort((a, b) => b[0] - a[0]), all = usd / mid; let left = all, got = 0, levels = 0;
    for (const [p, q] of list) { const n = Math.min(left, q); got += n * p; left -= n; levels++; if (left <= 1e-9) break; }
    return { cost: Math.max(0, (all - left) * mid - got), levels, short: left > 1e-9 };
  }

  // Solana announces every slot, about two and a half a second.
  function solana() {
    open("Solana", "wss://solana-rpc.publicnode.com", { jsonrpc: "2.0", id: 1, method: "slotSubscribe" }, m => { if (m.method !== "slotNotification") return false; say("slot", m.params.result.slot, Date.now()); }, { quiet: 20000 });
  }

  return { on: (k, f) => hear[k].push(f), px, price, trade, hit, count, seconds, state, book, bins, bookStream, exchanges, solana, ladders, sell, full };
})();
