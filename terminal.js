// The app page: the trade's own numbers, and panels of real public market data around it.
// Everything here is read by the visitor's browser. No keys, no server. market.js draws the panels it shares with the main page.
(() => {
  const { pen, roll, every, get, big, clamp, sum, font, still, HL, CB, OKX } = Kit;
  const DIM = "#a2a5aa", LINE = "#34373b", CARD = "#1d1f22", money2 = v => (v < 0 ? "−" : "") + "$" + Math.abs(v).toFixed(2);
  const move = (v, d = 2) => (v < 0 ? "−" : "+") + Math.abs(v).toFixed(d) + "%";
  const pane = id => $(id).closest(".pane"), size = () => s?.pos ? s.pos.stake * RULES.leverage : 0;
  const short = t => new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const redraw = (c, f) => { c._redraw = f; new ResizeObserver(f).observe(c); };
  const seen = new Map(), eye = new IntersectionObserver(es => es.forEach(e => { seen.set(e.target, e.isIntersecting); if (e.isIntersecting) e.target._redraw?.(); }), { rootMargin: "100px" });
  const need = +(100 / (100 + pnlAt(100, 100, 105)) * 100).toFixed(0);

  // Text from other sites is only ever written with textContent.
  function cells(row, list, tag) {
    list.forEach((v, i) => { const el = row.children[i] || row.appendChild(document.createElement(tag)); put(el, v); });
  }
  function kv(root, list) {
    list.forEach(([k, v], i) => {
      let d = root.children[i];
      if (!d) { d = root.appendChild(document.createElement("div")); d.append(document.createElement("dt"), document.createElement("dd")); }
      put(d.children[0], k); put(d.children[1], v);
    });
  }

  // ---------- candles, with a box for every trade from liquidation to take profit ----------
  const RANGE = { "6H": [60, 6], "1D": [300, 24], "3D": [900, 72], "1W": [3600, 168], "1M": [21600, 720], "6M": [86400, 4320] };
  const cc = $("#candles"); let range = "1W", bars = [], barsOf = "", mx = null, my = null;
  async function loadBars() {
    const want = range, [step, hrs] = RANGE[want], got = await Feed.candles(Date.now() / 1000 - hrs * 3600, step);
    if (want !== range) return;
    bars = got; barsOf = want; candles();
  }
  function live(price) {
    if (!bars.length || barsOf !== range) return;
    const step = RANGE[range][0], t = Math.floor(Date.now() / 1000 / step) * step, b = bars.at(-1);
    if (t > b.t) bars.push({ t, open: b.close, high: Math.max(b.close, price), low: Math.min(b.close, price), close: price, v: 0 });
    else { b.close = price; b.high = Math.max(b.high, price); b.low = Math.min(b.low, price); }
  }
  const nice = v => { const p = 10 ** Math.floor(Math.log10(v)), m = v / p; return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p; };
  function candles() {
    if (!bars.length || !s) return;
    const [g, W, H] = pen(cc), step = RANGE[barsOf][0], R = W - 62, B = H - 26, VOL = Math.min(60, H * .13), p = s.pos;
    const t0 = bars[0].t, t1 = bars.at(-1).t + step, room = (t1 - t0) * .04, x = t => (t - t0) / (t1 - t0 + room) * R;
    let lo = Math.min(...bars.map(b => b.low)), hi = Math.max(...bars.map(b => b.high));
    if (p) { lo = Math.min(lo, p.liq * .992); hi = Math.max(hi, p.tp * 1.006); }
    const F = B - VOL - 8, y = v => 12 + (hi - v) / (hi - lo) * (F - 12);
    // Scale
    g.font = font(400, 12); g.textAlign = "left"; g.textBaseline = "middle";
    const gap = nice((hi - lo) / 6);
    for (let v = Math.ceil(lo / gap) * gap; v < hi; v += gap) { g.fillStyle = "#2a2d30"; g.fillRect(0, y(v), R, 1); g.fillStyle = DIM; g.fillText(v.toFixed(gap < 1 ? 1 : 0), R + 10, y(v)); }
    g.textAlign = "center"; const hours = (t1 - t0) / 3600, every = [1, 2, 3, 6, 12, 24, 48, 168, 336, 720, 1440].find(h => hours / h <= R / 90) ?? 2880;
    // Ticks sit on round local hours or on midnights
    const tick = new Date(t0 * 1000); tick.setMinutes(0, 0, 0); if (every >= 24) tick.setHours(0); else tick.setHours(Math.ceil(tick.getHours() / every) * every);
    for (; tick / 1000 < t1; every >= 24 ? tick.setDate(tick.getDate() + every / 24) : tick.setHours(tick.getHours() + every)) { const X = x(tick / 1000); if (X < 24 || X > R - 24) continue; g.fillText(every >= 24 || !tick.getHours() ? tick.toLocaleDateString([], { month: "short", day: "numeric" }) : tick.toLocaleTimeString([], { hour: "numeric" }), X, H - 9); }
    // One box per trade
    g.save(); g.beginPath(); g.rect(0, 0, R, B); g.clip();
    const now = Date.now() / 1000;
    for (const t of s.closed) {
      if (t.closedAt < t0) continue;
      const l = levels(t.entry), a = x(t.openedAt), b = x(t.closedAt), q = 9;
      g.strokeStyle = "#4a4a4a"; g.lineWidth = 1; g.strokeRect(a + .5, y(l.tp), Math.max(1, b - a), y(l.liq) - y(l.tp));
      const ey = y(t.kind === "win" ? l.tp : l.liq);
      g.fillStyle = t.kind === "win" ? CARD : "#fff"; g.strokeStyle = "#fff"; g.lineWidth = 1.5; g.fillRect(b - q / 2, ey - q / 2, q, q); g.strokeRect(b - q / 2, ey - q / 2, q, q);
    }
    // Volume, then candles: hollow is up, solid is down
    const w = Math.max(1, x(t0 + step) * .68), vmax = Math.max(1, ...bars.map(b => b.v || 0));
    for (const b of bars) { const h = (b.v || 0) / vmax * VOL; g.fillStyle = "#3a3a3a"; g.fillRect(x(b.t + step / 2) - w / 2, B - h, w, h); }
    g.lineWidth = 1;
    for (const b of bars) {
      const c = x(b.t + step / 2), up = b.close >= b.open, a = y(Math.max(b.open, b.close)), h = Math.max(1, Math.abs(y(b.open) - y(b.close)));
      g.fillStyle = "#fff"; g.fillRect(c - .5, y(b.high), 1, y(b.low) - y(b.high));
      if (up && w > 3) { g.fillStyle = CARD; g.fillRect(c - w / 2, a, w, h); g.strokeStyle = "#fff"; g.strokeRect(c - w / 2 + .5, a + .5, w - 1, Math.max(.5, h - 1)); }
      else { g.globalAlpha = up ? .55 : 1; g.fillRect(c - w / 2, a, w, h); g.globalAlpha = 1; }
    }
    // The open trade: a line to reach and a floor to stay off
    if (p) {
      const a = Math.max(0, x(p.openedAt)), e = x(now);
      g.fillStyle = "#fff"; g.fillRect(a, y(p.tp) - 1, R - a, 2);
      g.globalCompositeOperation = "difference"; g.fillRect(a, y(p.liq), R - a, Math.max(4, F + 4 - y(p.liq))); g.globalCompositeOperation = "source-over";
      g.strokeStyle = "#999"; g.setLineDash([2, 4]); g.beginPath(); g.moveTo(a, y(p.entry)); g.lineTo(R, y(p.entry)); g.stroke(); g.setLineDash([]);
      const tag = (txt, v, dy) => { g.font = font(600, 13); g.textAlign = "right"; const k = g.measureText(txt).width; g.fillStyle = CARD; g.fillRect(R - k - 12, y(v) + dy - 9, k + 8, 18); g.fillStyle = "#fff"; g.fillText(txt, R - 8, y(v) + dy); };
      tag(`Take profit ${sol(p.tp)}`, p.tp, 14); tag(`Liquidation ${sol(p.liq)}`, p.liq, -13);
    }
    if (p) { g.font = font(600, 13); g.textAlign = "left"; g.lineJoin = "round"; g.lineWidth = 5; g.strokeStyle = CARD; const a = Math.max(0, x(p.openedAt)) + 12, b = y(p.entry) - 12; g.strokeText(`Entry ${sol(p.entry)}`, a, b); g.fillStyle = "#fff"; g.fillText(`Entry ${sol(p.entry)}`, a, b); }
    g.restore();
    // Price tag and crosshair
    const chip = (v, solid) => { const yy = clamp(y(v), 10, B - 10); g.fillStyle = solid ? "#fff" : "#444"; g.fillRect(R, yy - 10, 62, 20); g.fillStyle = solid ? "#000" : "#fff"; g.font = font(600, 13); g.textAlign = "left"; g.fillText(v.toFixed(2), R + 10, yy + .5); };
    chip(s.price, true);
    let b = bars.at(-1);
    if (mx !== null && mx < R) {
      const at = t0 + mx / R * (t1 - t0 + room) - step / 2; b = bars.reduce((m, c) => Math.abs(c.t - at) < Math.abs(m.t - at) ? c : m);  // hours can be missing
      g.fillStyle = "#777"; g.fillRect(mx, 0, 1, B); if (my < F) { g.fillRect(0, my, R, 1); chip(hi - (my - 12) / (F - 12) * (hi - lo), false); }
    }
    const d = new Date(b.t * 1000);
    put($("#ohlc"), `${d.toLocaleString([], step >= 86400 ? { month: "short", day: "numeric", timeZone: "UTC" } : { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}   Open ${b.open.toFixed(2)}   High ${b.high.toFixed(2)}   Low ${b.low.toFixed(2)}   Close ${b.close.toFixed(2)}   ${move((b.close / b.open - 1) * 100)}`);
  }
  for (const k in RANGE) {
    const b = document.createElement("button"); b.type = "button"; b.textContent = k; b.setAttribute("aria-pressed", k === range);
    b.addEventListener("click", () => { range = k; for (const o of $("#ranges").children) o.setAttribute("aria-pressed", o === b); loadBars().catch(() => put($("#ohlc"), "Can't load that range right now. Try again.")); });
    $("#ranges").append(b);
  }
  cc.addEventListener("pointermove", e => { const r = cc.getBoundingClientRect(); mx = e.clientX - r.left; my = e.clientY - r.top; candles(); });
  for (const n of ["pointerleave", "pointercancel"]) cc.addEventListener(n, () => { mx = my = null; candles(); });

  // ---------- the open trade ----------
  let fundLog = [], hlRate = null;
  function position() {
    const p = s.pos;
    if (!p) {
      const t = s.closed[0]; if (!t) return;
      put($("#ptitle"), `Trade ${t.n}, ${t.kind === "win" ? "won" : "liquidated"}`); put($("#ppnl"), signed(t.pnl)); put($("#proi"), `The next trade opens at ${time((Math.floor(Date.now() / 1000 / HOUR) + 1) * HOUR)}`);
      return;
    }
    const v = clamp((s.price - p.liq) / (p.tp - p.liq)), hrs = (Date.now() / 1000 - p.openedAt) / 3600;
    put($("#ptitle"), `Trade ${p.n}, open`); put($("#ppnl"), signed(s.pnl)); put($("#proi"), `${move(s.pnl / p.stake * 100, 1)} on the stake`);
    $("#gauge").style.setProperty("--v", v); $("#gauge").style.setProperty("--e", (p.entry - p.liq) / (p.tp - p.liq) * 100 + "%");
    $("#gauge").setAttribute("aria-label", `SOL is ${Math.round(v * 100)}% of the way from liquidation to take profit`);
    put($("#gl1"), `Liquidation ${sol(p.liq)}`); put($("#gl2"), `Take profit ${sol(p.tp)}`);
    const paid = sum(fundLog.filter(f => f[0] / 1000 >= p.openedAt).map(f => f[1])) * size();
    kv($("#pkv"), [
      ["Position", `${usd(size())}, ${Math.round(size() / p.entry).toLocaleString("en-US")} SOL`], ["Stake", usd(p.stake)], ["Entry", sol(p.entry)],
      ["To take profit", move((p.tp / s.price - 1) * 100)], ["To liquidation", move((p.liq / s.price - 1) * 100)],
      ["Open for", hrs < 48 ? plural(Math.floor(hrs), "hour") : `${Math.floor(hrs / 24)} days ${Math.floor(hrs % 24)} hours`],
      ["Real funding since it opened", fundLog.length ? (paid >= 0 ? `${money2(paid)} paid` : `${money2(-paid)} earned`) : "–"],
      ["Chance to win if SOL moves at random", `${Math.round(v * 100)}%`], ["Win rate it needs to break even", `${need}%`],
    ]);
  }
  function outcomes() {
    const p = s.pos; if (!p) return;
    kv($("#outcomes"), [5, 4, 2, 0, -2, -4, -6, -8, -9].map(m => { const px = p.entry * (1 + m / 100); return [`SOL at ${sol(px)}`, m === 5 ? `Took profit, ${signed(pnlAt(p.stake, p.entry, p.tp))}` : m === -9 ? `Liquidated, ${signed(-p.stake)}` : signed(pnlAt(p.stake, p.entry, px))]; }));
  }
  Kit.onFunding = f => { fundLog = f; if (s) position(); };

  // ---------- Hyperliquid's live stream: order book, trades, funding ----------
  const ladder = $("#ladder"), prints = $("#prints"), N = 9; let bookMsg = null, recent = [], bookAt = 0, printsNew = false;
  const row = (cls, tags) => { const d = document.createElement("div"); d.className = cls; if (cls === "a" || cls === "b") d.append(document.createElement("i")); for (let i = 0; i < tags; i++) d.append(document.createElement("span")); return d; };
  {
    const h = row("h", 3); cells(h, ["Price", "Size", "Total"]); ladder.append(h);
    for (let i = 0; i < N; i++) ladder.append(row("a", 3)); ladder.append(row("mid", 2)); for (let i = 0; i < N; i++) ladder.append(row("b", 3));
    const h2 = row("h", 3); cells(h2, ["Price", "Size", "Time"]); prints.append(h2); for (let i = 0; i < 20; i++) prints.append(row("", 3));
  }
  function drawBook() {
    if (!bookMsg) return;
    const [bids, asks] = bookMsg.levels, tot = a => { let t = 0; return a.slice(0, N).map(l => (t += l.px * l.sz)); }, tb = tot(bids), ta = tot(asks), max = Math.max(tb.at(-1), ta.at(-1));
    const set = (d, l, t) => { d.firstChild.style.setProperty("--w", t / max); put(d.children[1], (+l.px).toFixed(3)); put(d.children[2], big(l.px * l.sz)); put(d.children[3], big(t)); };
    for (let i = 0; i < N; i++) { if (asks[i]) set(ladder.children[N - i], asks[i], ta[i]); if (bids[i]) set(ladder.children[N + 2 + i], bids[i], tb[i]); }
    const mid = (+bids[0].px + +asks[0].px) / 2, m = ladder.children[N + 1]; put(m.children[0], "$" + mid.toFixed(3)); put(m.children[1], `${((asks[0].px - bids[0].px) / mid * 100).toFixed(3)}% apart`);
    // What selling the whole position into this book would cost
    let left = size() / mid, got = 0; const all = left; for (const l of bids) { const q = Math.min(left, +l.sz); got += q * l.px; left -= q; if (left <= 0) break; }
    if (all) put($("#slip"), left > 0 ? `The whole ${usd(size())} position is bigger than the buy orders shown here.` : `Selling the whole ${usd(size())} position now would cost about ${usd(all * mid - got)} in slippage.`);
  }
  function drawPrints() {
    recent.slice(0, 20).forEach((t, i) => { const d = prints.children[i + 1]; d.className = t.side === "B" ? "" : "s"; put(d.children[0], (+t.px).toFixed(3)); put(d.children[1], big(t.px * t.sz)); put(d.children[2], new Date(t.time).toLocaleTimeString([], { hour12: false })); });
  }
  const opened = Date.now(); let hlws = null, coinsOn = [];
  const follow = () => { if (hlws?.readyState === 1) for (const coin of coinsOn) if (coin !== "SOL") hlws.send(JSON.stringify({ method: "subscribe", subscription: { type: "activeAssetCtx", coin } })); };
  function stream() {
    let last = Date.now(); const ws = hlws = new WebSocket("wss://api.hyperliquid.xyz/ws");
    const dog = setInterval(() => { if (Date.now() - last > 40000) ws.close(); else if (ws.readyState === 1) ws.send('{"method":"ping"}'); }, 20000);
    ws.onopen = () => { for (const type of ["l2Book", "trades", "activeAssetCtx"]) ws.send(JSON.stringify({ method: "subscribe", subscription: { type, coin: "SOL" } })); follow(); };
    ws.onmessage = e => {
      last = Date.now(); const m = JSON.parse(e.data);
      if (m.channel === "l2Book") { bookMsg = m.data; const [b, a] = m.data.levels; if (b[0] && a[0]) Live.price("Hyperliquid", (+b[0].px + +a[0].px) / 2); const q = l => l.map(x => [x.px, x.sz]); Live.full("Hyperliquid", q(b), q(a)); }
      if (m.channel === "trades") { recent = [...m.data].sort((a, b) => b.time - a.time).concat(recent).slice(0, 20); printsNew = true; for (const t of m.data) if (t.time > opened) Live.trade("Hyperliquid", +t.px, +t.sz, t.side === "B", t.time); }
      if (m.channel === "activeAssetCtx" && m.data.coin !== "SOL") perpLive(m.data.coin, m.data.ctx);
      if (m.channel === "activeAssetCtx" && m.data.coin === "SOL") { perpLive("SOL", m.data.ctx); hlRate = +m.data.ctx.funding; Kit.rate = hlRate; venue.hl = { px: +m.data.ctx.markPx, vol: +m.data.ctx.dayNtlVlm, oi: m.data.ctx.openInterest * m.data.ctx.markPx, rate: hlRate, hours: 1 }; }
      if (m.channel !== "pong" && m.channel !== "subscriptionResponse") { Live.hit("Hyperliquid"); Kit.ok.Hyperliquid = last; delete Kit.bad.Hyperliquid; for (const c of [ladder, prints]) c.closest(".pane").classList.remove("down"); }
    };
    ws.onclose = () => { clearInterval(dog); Kit.bad.Hyperliquid = Date.now(); for (const c of [ladder, prints]) { const q = c.closest(".pane"); q.dataset.down = "Can't reach Hyperliquid right now. Trying again."; q.classList.add("down"); } setTimeout(stream, 3000); };
  }
  setInterval(() => { if (document.hidden) return; if (bookMsg && bookMsg.time !== bookAt && seen.get(ladder) !== false) { bookAt = bookMsg.time; drawBook(); } if (printsNew && seen.get(prints) !== false) { printsNew = false; drawPrints(); } }, 250);

  // ---------- big trades and liquidations ----------
  let events = []; const known = new Set();
  function event(key, t, who, what, v) {
    if (known.has(key)) return; known.add(key);
    events.push({ key, t, who, what, v }); events.sort((a, b) => b.t - a.t); events = events.slice(0, 9);
    const root = $("#log"); if (!events.some(e => e.key === key)) return;
    const had = new Set([...root.children].map(c => c._key)), first = !had.size || had.has(undefined);
    root.replaceChildren(...events.map(e => { const li = document.createElement("li"), a = document.createElement("span"), b = document.createElement("span"), c = document.createElement("b"); li._key = e.key; if (!first && !had.has(e.key)) li.className = "new"; a.textContent = time(e.t / 1000); b.textContent = `${e.what}, ${e.who}`; c.textContent = usd(e.v); li.append(a, b, c); return li; }));
  }
  function bigTrade(who, px, sz, buy, t) { const v = px * sz; if (v >= 25000) event(`${who}${t}${sz}${buy}`, t, who, buy ? "Buy" : "Sell", v); }
  Live.on("trade", bigTrade);
  Live.on("liq", (who, px, sz, long, t) => { const v = px * sz; if (v >= 1000) event(`l${t}${v}`, t, who, long ? "Long liquidated" : "Short liquidated", v); });
  Kit.onLiqs = l => { for (const x of l) if (x.v >= 1000) event(`l${x.t}${x.v}`, x.t, "OKX", x.long ? "Long liquidated" : "Short liquidated", x.v); };

  // ---------- the same coin everywhere ----------
  const venue = {}, V = [["cb", "Coinbase", "Spot"], ["kr", "Kraken", "Spot"], ["bs", "Bitstamp", "Spot"], ["ge", "Gemini", "Spot"], ["bi", "Binance", "Spot"], ["hl", "Hyperliquid", "Futures"], ["ok", "OKX", "Futures"], ["by", "Bybit", "Futures"], ["bg", "Bitget", "Futures"], ["ga", "Gate", "Futures"]];
  const BG = "https://api.bitget.com/api/v2/mix/market/", GA = "https://api.gateio.ws/api/v4/futures/usdt/", BGQ = "?productType=USDT-FUTURES&symbol=SOLUSDT";
  const read = {
    cb: async () => { const r = await get(CB + "/stats"); return { px: +r.last, vol: r.volume * r.last }; },
    kr: async () => { const r = (await get("https://api.kraken.com/0/public/Ticker?pair=SOLUSD")).result.SOLUSD; return { px: +r.c[0], vol: r.v[1] * r.p[1] }; },
    bs: async () => { const r = await get("https://www.bitstamp.net/api/v2/ticker/solusd/?t=" + Date.now()); return { px: +r.last, vol: r.volume * r.vwap }; },
    ge: async () => { const r = await get("https://api.gemini.com/v1/pubticker/solusd"); return { px: +r.last, vol: +r.volume.USD }; },
    bi: async () => { const r = await get("https://data-api.binance.vision/api/v3/ticker/24hr?symbol=SOLUSDT"); return { px: +r.lastPrice, vol: +r.quoteVolume }; },
    ok: async () => {
      const [a, b, c] = (await Promise.all([get("https://www.okx.com/api/v5/market/ticker?instId=SOL-USDT-SWAP"), get(OKX + "funding-rate?instId=SOL-USDT-SWAP"), get(OKX + "open-interest?instType=SWAP&instId=SOL-USDT-SWAP")])).map(r => r.data[0]);
      return { px: +a.last, vol: a.volCcy24h * a.last, oi: +c.oiUsd, rate: +b.fundingRate, hours: (b.nextFundingTime - b.fundingTime) / 36e5 };
    },
    bg: async () => { const [a, b] = (await Promise.all([get(BG + "ticker" + BGQ), get(BG + "current-fund-rate" + BGQ)])).map(r => r.data[0]); return { px: +a.lastPr, vol: +a.quoteVolume, oi: a.holdingAmount * a.lastPr, rate: +b.fundingRate, hours: +b.fundingRateInterval }; },
    ga: async () => { const [[a], b] = await Promise.all([get(GA + "tickers?contract=SOL_USDT"), get(GA + "contracts/SOL_USDT")]); return { px: +a.last, vol: +a.volume_24h_quote, oi: a.total_size * b.quanto_multiplier * a.last, rate: +b.funding_rate, hours: b.funding_interval / 3600 }; },
  };
  let others = {};  // Binance and Bybit funding, as reported by Hyperliquid
  async function loadVenues() {
    const names = Object.fromEntries(V.map(v => [v[0], v[1]]));
    await Promise.all(Object.entries(read).map(async ([k, f]) => { try { venue[k] = await f(); venue[k].at = Date.now(); Kit.ok[names[k]] = Date.now(); delete Kit.bad[names[k]]; } catch { if (Date.now() - (venue[k]?.at ?? 0) < 60000) return; delete venue[k]; Kit.bad[names[k]] = Date.now(); } }));
    venues();
    if (!Object.keys(read).some(k => venue[k])) throw new Error("none");
  }
  // The slow requests bring volumes and funding; the streams bring the price itself.
  function freshen() { for (const [k, n] of V) { const p = Live.px[n]; if (!p || Date.now() - p.t > 120000) { if (k === "by") delete venue.by; continue; } venue[k] = { ...venue[k], ...p, at: Date.now() }; Kit.ok[n] = Math.max(Kit.ok[n] ?? 0, p.t); } }
  function venues() {
    freshen();
    const base = venue.cb?.px, body = $("#vt tbody");
    V.forEach(([k, n, kind], i) => { const v = venue[k], tr = body.rows[i] || body.insertRow(); cells(tr, [n, kind, v ? "$" + v.px.toFixed(3) : "no answer", v && base && k !== "cb" ? move((v.px / base - 1) * 100, 3) : "–", v?.vol ? big(v.vol) : "–"], "td"); tr.cells[1].className = "d"; });
    const px = V.map(v => venue[v[0]]?.px).filter(Boolean), fut = V.map(v => venue[v[0]]).filter(v => v?.oi);
    if (px.length > 1) put($("#vsay"), `The cheapest and dearest are ${((Math.max(...px) / Math.min(...px) - 1) * 100).toFixed(2)}% apart. The trade follows Coinbase.`);
    if (fut.length) { put($("#oin"), String(fut.length)); roll($("#oisum"), sum(fut.map(v => v.oi)), big); roll($("#fvol"), sum(fut.map(v => v.vol || 0)), big); }
    costs();
  }
  async function loadOthers() {
    const a = (await get(HL, { type: "predictedFundings" })).find(x => x[0] === "SOL")[1];
    others = {}; for (const [k, v] of a) if (v && k !== "HlPerp") others[{ BinPerp: "Binance", BybitPerp: "Bybit" }[k] || k] = { rate: +v.fundingRate, hours: v.fundingIntervalHours };
    costs();
  }
  function costs() {
    if (!size()) return;
    const list = [...V.map(v => [v[1], venue[v[0]]]), ...Object.entries(others).filter(([n]) => n !== "Bybit" || !venue.by?.hours)].filter(v => v[1]?.hours > 0 && Number.isFinite(v[1].rate)).map(([n, v]) => [n, v.rate * 24 / v.hours * size()]).sort((a, b) => a[1] - b[1]);
    if (!list.length) return;
    const lo = Math.min(0, list[0][1]), hi = Math.max(0, list.at(-1)[1]), w = hi - lo || 1, z = -lo / w * 100, root = $("#costs");
    while (root.children.length > list.length) root.lastChild.remove();
    list.forEach(([n, v], i) => {
      let li = root.children[i]; if (!li) { li = root.appendChild(document.createElement("li")); li.append(document.createElement("b"), document.createElement("span"), document.createElement("span")); li.children[1].append(document.createElement("i"), document.createElement("u")); }
      const t = li.children[1]; t.className = v < 0 ? "t neg" : "t"; t.style.cssText = `--z:${z}%;--w:${Math.abs(v) / w * 100}%;--l:${v < 0 ? z - Math.abs(v) / w * 100 : z}%`; put(li.children[0], n); put(li.children[2], money2(v));
    });
    const [n, v] = list[0]; put($("#csay"), `Holding this ${usd(size())} position ${v < 0 ? `would earn ${money2(-v)}` : `would cost ${money2(v)}`} a day on ${n}, the best of ${list.length} right now.`);
  }

  // ---------- the biggest futures markets ----------
  let perps = []; Kit.perps = () => perps;
  const perpLive = (n, c) => { const p = perps.find(q => q.n === n); if (p) { Object.assign(p, { px: +c.markPx, was: +c.prevDayPx, oi: c.openInterest * c.markPx, f: c.funding * 24 }); p.new = true; } };
  async function loadPerps() {
    const [meta, ctx] = await get(HL, { type: "metaAndAssetCtxs" });
    perps = ctx.map((c, i) => ({ n: meta.universe[i].name, px: +c.markPx, was: +c.prevDayPx, oi: c.openInterest * c.markPx, f: c.funding * 24 })).filter(c => c.px && c.was && !meta.universe.find(u => u.name === c.n).isDelisted).sort((a, b) => b.oi - a.oi).slice(0, 8);
    const names = perps.map(p => p.n); if (names.join() !== coinsOn.join()) { coinsOn = names; follow(); } drawPerps();
  }
  function drawPerps() {
    const body = $("#pt tbody");
    perps.forEach((c, i) => { const ch = (c.px / c.was - 1) * 100, tr = body.rows[i] || body.insertRow(); cells(tr, [c.n, "$" + c.px.toLocaleString("en-US", { maximumSignificantDigits: 5 }), move(ch), big(c.oi), move(c.f * 100, 3), ch <= -LIQ * 100 ? "Liquidated" : ch >= 5 ? "Took profit" : move(ch * RULES.leverage, 0)], "td"); });
  }

  // ---------- small charts ----------
  const chart = (id, f) => { const c = $(id); redraw(c, f); eye.observe(c); return c; };
  function line(g, pts, w, dash) { g.beginPath(); pts.forEach(([x, y]) => g.lineTo(x, y)); g.lineWidth = w; g.lineJoin = "round"; g.setLineDash(dash || []); g.stroke(); g.setLineDash([]); }

  let days = [];
  const mc = chart("#moves", moves);
  async function loadMoves() {
    days = (await Feed.candles(Date.now() / 1000 - 90 * 86400, 86400)).map(d => ({ ...d, r: (d.high / d.low - 1) * 100 })); const sorted = days.map(d => d.r).sort((a, b) => a - b), over = days.filter(d => d.r >= LIQ * 100).length;
    put($("#msay"), `High to low on Coinbase, 90 days. A normal day covers ${sorted[sorted.length >> 1].toFixed(1)}%. On ${plural(over, "day")} it covered ${Math.round(LIQ * 100)}% or more, the distance from entry to liquidation.`); moves();
  }
  function moves() {
    if (!days.length) return; const [g, W, H] = pen(mc), B = H - 22, max = Math.max(10, ...days.map(d => d.r)) * 1.08, w = W / days.length, L = LIQ * 100, y = v => B - v / max * (B - 8);
    days.forEach((d, i) => { const h = B - y(d.r); if (d.r >= L) { g.fillStyle = "#fff"; g.fillRect(i * w, y(d.r), w * .7, h); } else { g.fillStyle = "#666"; g.fillRect(i * w, y(d.r), w * .7, h); } if (mc._x != null && Math.floor(mc._x / w) === i) { g.strokeStyle = "#fff"; g.strokeRect(i * w - 1, y(d.r) - 2, w * .7 + 2, h + 3); } });
    g.fillStyle = "#fff"; g.fillRect(0, y(L), W, 1); g.font = font(500, 13); g.textAlign = "left"; g.fillText(`${Math.round(L)}%`, 0, y(L) - 6);
    g.fillStyle = DIM; g.font = font(400, 13); g.fillText(short(days[0].t * 1000), 0, H - 4); g.textAlign = "right"; g.fillText("Today", W, H - 4);
  }
  hover(mc, (x, _, w) => { const d = days[clamp(Math.floor(x / w * days.length), 0, days.length - 1)]; return d ? `${short(d.t * 1000)}: ${sol(d.low)} to ${sol(d.high)}, ${d.r.toFixed(1)}%` : ""; });

  let coinsNow = null;
  const bc = chart("#beta", beta);
  async function loadBeta() {
    const one = async p => new Map((await get(`https://api.exchange.coinbase.com/products/${p}/candles?granularity=3600`)).map(c => [c[0], c[4]]));
    const [a, b, c] = await Promise.all(["SOL-USD", "BTC-USD", "ETH-USD"].map(one)), t = [...a.keys()].filter(k => b.has(k) && c.has(k)).sort((x, y) => x - y);
    const ret = m => t.slice(1).map((k, i) => m.get(k) / m.get(t[i]) - 1), rs = ret(a), rb = ret(b), avg = v => sum(v) / v.length, ms = avg(rs), mb = avg(rb);
    const cov = avg(rs.map((v, i) => (v - ms) * (rb[i] - mb))), vb = avg(rb.map(v => (v - mb) ** 2));
    coinsNow = { t, v: [a, b, c].map(m => t.map(k => (m.get(k) / m.get(t[0]) - 1) * 100)) };
    put($("#bsay"), `Over ${Math.round((t.at(-1) - t[0]) / 86400)} days, a 1% hourly move in bitcoin came with about ${(cov / vb).toFixed(1)}% in SOL.`); beta();
  }
  function beta() {
    if (!coinsNow) return; const [g, W, H] = pen(bc), R = W - 84, all = coinsNow.v.flat(), lo = Math.min(...all), hi = Math.max(...all), y = v => 8 + (hi - v) / (hi - lo) * (H - 16), n = coinsNow.t.length - 1;
    g.fillStyle = LINE; g.fillRect(0, y(0), R, 1);
    const style = [[2.5, null, "#fff"], [1.5, null, "#999"], [1.5, [2, 3], "#999"]], names = ["SOL", "BTC", "ETH"];
    coinsNow.v.forEach((v, k) => { g.strokeStyle = style[k][2]; line(g, v.map((p, i) => [i / n * R, y(p)]), style[k][0], style[k][1]); });
    // End labels, nudged apart so they never overlap
    const ends = coinsNow.v.map((v, k) => ({ k, v: v.at(-1), y: y(v.at(-1)) })).sort((a, b) => a.y - b.y); ends[0].y = clamp(ends[0].y, 8, H - 40); for (let i = 1; i < 3; i++) ends[i].y = Math.max(ends[i].y, ends[i - 1].y + 16); const ex = Math.max(0, ends[2].y - (H - 8)); ends.forEach(e => (e.y -= ex));
    g.textBaseline = "middle"; g.textAlign = "left"; for (const e of ends) { g.fillStyle = e.k ? "#a0a0a0" : "#fff"; g.font = font(e.k ? 400 : 600, 13); g.fillText(`${names[e.k]} ${move(e.v, 1)}`, R + 8, e.y); }
    if (bc._x != null && bc._x < R) { g.fillStyle = "#777"; g.fillRect(bc._x, 0, 1, H); }
  }
  hover(bc, (x, _, w) => { if (!coinsNow) return ""; const i = Math.round(x / (w - 84) * (coinsNow.t.length - 1)); return coinsNow.t[i] ? `${new Date(coinsNow.t[i] * 1000).toLocaleString([], { month: "short", day: "numeric", hour: "numeric" })}: SOL ${move(coinsNow.v[0][i], 1)}, BTC ${move(coinsNow.v[1][i], 1)}, ETH ${move(coinsNow.v[2][i], 1)}` : ""; });

  // Bars from zero, used for mood and network speed
  function barChart(c, vals, max, lit) { if (!vals.length) return; const [g, W, H] = pen(c), w = W / vals.length; g.fillStyle = LINE; g.fillRect(0, H - 1, W, 1); vals.forEach((v, i) => { const h = v / max * (H - 6), on = c._x != null ? Math.floor(c._x / w) === i : lit(i); g.fillStyle = on ? "#fff" : "#666"; g.fillRect(i * w, H - h, w * .72, h); }); }
  let moods = [], tpsv = [];
  const gc = chart("#mood", () => barChart(gc, moods.map(m => m.v), 100, i => i === moods.length - 1)), nc = chart("#tpsc", () => barChart(nc, tpsv.map(t => t.v), Math.max(...tpsv.map(t => t.v)) * 1.05, i => i === tpsv.length - 1));
  async function loadMood() { moods = (await get("https://api.alternative.me/fng/?limit=30")).data.map(d => ({ v: +d.value, s: d.value_classification, t: d.timestamp * 1000 })).reverse(); const m = moods.at(-1); roll($("#fg"), m.v, v => String(Math.round(v))); put($("#fgs"), m.s); gc._redraw(); }
  hover(gc, (x, _, w) => { const m = moods[clamp(Math.floor(x / w * moods.length), 0, moods.length - 1)]; return m ? `${short(m.t)}: ${m.v}, ${m.s}` : ""; });

  // ---------- the simulation's running score ----------
  const sc = chart("#score", score);
  function score() {
    if (!s) return; const [g, W, H] = pen(sc), t0 = START, t1 = Date.now() / 1000, max = Math.max(1, s.burnedUsd, s.lostUsd) * 1.08, x = t => (t - t0) / (t1 - t0) * W, y = v => H - 2 - v / max * (H - 10);
    const steps = kind => { let v = 0; const p = [[0, y(0)]]; for (const t of [...s.closed].reverse()) if ((t.kind === "win") === kind) { p.push([x(t.closedAt), y(v)]); v += Math.abs(t.pnl); p.push([x(t.closedAt), y(v)]); } p.push([W, y(v)]); return p; };
    const L = steps(false); g.fillStyle = "#fff"; g.beginPath(); L.forEach(([a, b]) => g.lineTo(a, b)); g.lineTo(W, H); g.lineTo(0, H); g.fill();
    g.globalCompositeOperation = "difference"; g.strokeStyle = "#fff"; line(g, steps(true), 2.5); g.globalCompositeOperation = "source-over";
  }

  // ---------- Solana itself ----------
  const rpc = async (method, params = []) => { const r = await get("https://solana-rpc.publicnode.com", { jsonrpc: "2.0", id: 1, method, params }); if (r.error) throw new Error(r.error.message); return r.result; };
  let net = {};
  async function loadNet() {
    const [p, e] = await Promise.all([rpc("getRecentPerformanceSamples", [60]), rpc("getEpochInfo")]);
    tpsv = p.map(q => ({ v: q.numNonVoteTransactions / q.samplePeriodSecs, ms: q.samplePeriodSecs / q.numSlots * 1000 })).reverse();
    roll($("#tps"), tpsv.at(-1).v, v => Math.round(v).toLocaleString("en-US")); if (!Live.state.Solana?.ok) put($("#slot"), e.absoluteSlot.toLocaleString("en-US")); put($("#nsay"), "Transactions a second without votes, last hour");
    net.block = `${Math.round(tpsv.at(-1).ms)} ms`; net.epoch = `${e.epoch}, ${Math.round(e.slotIndex / e.slotsInEpoch * 100)}% done`; nc._redraw(); network();
  }
  hover(nc, (x, _, w) => { const i = clamp(Math.floor(x / w * tpsv.length), 0, tpsv.length - 1), t = tpsv[i]; return t ? `${Math.round(t.v).toLocaleString("en-US")} a second, about ${plural(tpsv.length - 1 - i, "minute")} ago` : ""; });
  function network() { kv($("#nkv"), [["Traded on Solana exchanges, 24h", net.dex ?? "–"], ["Against the day before", net.dexCh ?? "–"], ["Traded in 7 days", net.dex7 ?? "–"], ["Fees paid on Solana, 24h", net.fees ?? "–"], ["Time per slot", net.block ?? "–"], ["Epoch", net.epoch ?? "–"]]); }
  async function loadLlama() {
    const q = "?excludeTotalDataChart=true&excludeTotalDataChartBreakdown=true", [d, f] = await Promise.all(["dexs", "fees"].map(k => get(`https://api.llama.fi/overview/${k}/solana${q}`)));
    net.dex = big(d.total24h); net.dex7 = big(d.total7d); net.dexCh = move(d.change_1d, 1); net.fees = big(f.total24h); network();
  }
  let tvl = [];
  const vc = chart("#tvlc", drawTvl);
  async function loadTvl() { tvl = (await get("https://api.llama.fi/v2/historicalChainTvl/Solana")).slice(-180); const v = tvl.at(-1).tvl; roll($("#tvl"), v, big); put($("#tvls"), `${move((v / tvl.at(-31).tvl - 1) * 100, 1)} in 30 days`); drawTvl(); }
  function drawTvl() {
    if (!tvl.length) return; const [g, W, H] = pen(vc), v = tvl.map(t => t.tvl), max = Math.max(...v) * 1.05, y = a => H - a / max * (H - 4), x = i => i / (v.length - 1) * W;
    g.fillStyle = "#333"; g.beginPath(); g.moveTo(0, H); v.forEach((a, i) => g.lineTo(x(i), y(a))); g.lineTo(W, H); g.fill(); line(g, v.map((a, i) => [x(i), y(a)]), 2);
    if (vc._x != null) g.fillRect(vc._x, 0, 1, H);
  }
  hover(vc, (x, _, w) => { const t = tvl[clamp(Math.round(x / w * (tvl.length - 1)), 0, tvl.length - 1)]; return t ? `${short(t.date * 1000)}: ${big(t.tvl)}` : ""; });

  // ---------- top strip and sources ----------
  async function loadCap() { roll($("#mcap"), (await get("https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=solana"))[0].market_cap, big); }
  const SRC = ["Coinbase", "Hyperliquid", "Binance", "OKX", "Bybit", "Kraken", "Bitstamp", "Gemini", "Bitget", "Gate", "Solana", "DefiLlama", "Alternative.me", "CoinGecko"];
  function top() {
    const left = 3600 - Math.floor(Date.now() / 1000) % 3600; put($("#fnext"), `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`);
    if (hlRate !== null) put($("#fnow"), move(hlRate * 100, 5));
    if (feed.at && Date.now() - feed.at < 20000) Kit.ok.Coinbase = feed.at;
    const root = $("#srcs");
    SRC.forEach((n, i) => {
      let li = root.children[i]; if (!li) { li = root.appendChild(document.createElement("li")); li.append(document.createElement("i"), document.createElement("span"), document.createElement("small")); }
      const ok = Kit.ok[n], age = ok ? (Date.now() - ok) / 1000 : 0, bad = Kit.bad[n] > (ok ?? 0); li.className = ok && !bad ? "" : "old";
      put(li.children[1], n); put(li.children[2], bad ? "no answer" : !ok ? "waiting" : age < 5 ? "now" : age < 90 ? `${Math.round(age)}s ago` : `${Math.round(age / 60)}m ago`);
    });
  }

  let shown = "";
  window.onState = () => {
    live(s.price);  position(); outcomes();
    if (seen.get(cc) !== false) candles();
    const k = s.closed.length + "" + Math.round(s.burnedUsd); if (k !== shown) { shown = k; roll($("#eb"), s.burnedUsd, usd); roll($("#el"), s.lostUsd, usd); score(); }
  };
  Live.on("price", (n, px) => { if (n === "Coinbase") put($("#px"), sol(px)); });
  redraw(cc, candles); for (const c of [cc, ladder, prints]) eye.observe(c);
  every(loadBars, 60000, cc.closest(".pane"), "Coinbase");
  every(loadVenues, 30000, null, ""); every(loadOthers, 60000, null, "Hyperliquid"); every(loadPerps, 30000, pane("#pt"), "Hyperliquid");
  every(loadMoves, 600000, pane("#moves"), "Coinbase"); every(loadBeta, 300000, pane("#beta"), "Coinbase");
  every(loadMood, 1800000, pane("#mood"), "Alternative.me"); every(loadNet, 30000, pane("#tpsc"), "Solana");
  every(loadTvl, 1800000, pane("#tvlc"), "DefiLlama"); every(loadLlama, 600000, pane("#nkv"), "DefiLlama"); every(loadCap, 120000, null, "CoinGecko");
  stream(); network(); top(); setInterval(() => { if (document.hidden) return; for (const n of SRC) { const t = Live.state[n]?.ok; if (t) Kit.ok[n] = Math.max(Kit.ok[n] ?? 0, t); } top(); if (seen.get($("#vt")) !== false) venues(); if (perps.length && seen.get($("#pt")) !== false) drawPerps(); }, 1000); eye.observe($("#vt")); eye.observe($("#pt"));
  document.fonts.ready.then(() => { candles(); });
  if (s) window.onState();
})();
