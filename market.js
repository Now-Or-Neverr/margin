// The live monitor: real public market data around the open trade, read by the browser.
// Order book and trades: Coinbase. Funding and open interest: Hyperliquid. Liquidations: OKX.
(() => {
  const still = document.documentElement.classList.contains("still");
  const FG = "#fff", DIM = "#a2a5aa", font = (w = 400, s = 13) => `${w} ${s}px "Instrument Sans",system-ui,sans-serif`;
  const big = v => v >= 1e9 ? "$" + (v / 1e9).toFixed(2) + "B" : v >= 1e6 ? "$" + (v / 1e6).toFixed(1) + "M" : v >= 1e4 ? "$" + (v / 1e3).toFixed(0) + "K" : usd(v);
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), sum = a => a.reduce((x, y) => x + y, 0);
  const get = async (url, body) => {
    const r = await fetch(url, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : { cache: "no-store" });
    if (!r.ok) throw new Error(r.status); return r.json();
  };
  const HL = "https://api.hyperliquid.xyz/info", CB = "https://api.exchange.coinbase.com/products/SOL-USD", OKX = "https://www.okx.com/api/v5/public/";

  // Shared with the app page. ok and bad hold when each source last answered or failed.
  const Kit = window.Kit = { ok: {}, bad: {} };

  function pen(c) {
    const w = c.clientWidth, h = c.clientHeight, d = Math.min(2, devicePixelRatio || 1);
    if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d); }
    const g = c.getContext("2d"); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h); g.fillStyle = g.strokeStyle = FG; g.lineWidth = 1; g.font = font();
    return [g, w, h];
  }
  const inView = new Set(), eye = new IntersectionObserver(es => es.forEach(e => { inView[e.isIntersecting ? "add" : "delete"](e.target); if (e.isIntersecting) wake(); }), { rootMargin: "100px" });

  // ---------- one tooltip for every chart ----------
  const tip = $("#tip");
  window.hover = (c, at) => {
    if (!c) return;
    const off = () => { tip.hidden = true; c._x = null; c._redraw?.(); };
    c.addEventListener("pointermove", e => {
      const b = c.getBoundingClientRect(), t = at(e.clientX - b.left, e.clientY - b.top, b.width, b.height);
      c._x = e.clientX - b.left; c._redraw?.();
      if (!t) { tip.hidden = true; return; }
      tip.textContent = t; tip.hidden = false;
      const w = tip.offsetWidth; tip.style.transform = `translate(${clamp(e.clientX - w / 2, 8, innerWidth - w - 8)}px,${Math.max(8, e.clientY - tip.offsetHeight - 16)}px)`;
    });
    c.addEventListener("pointerleave", off); c.addEventListener("pointercancel", off); addEventListener("scroll", () => { if (c._x != null) off(); }, { passive: true });
  };

  // ---------- numbers that roll to their new value ----------
  const rolls = new Map();
  function roll(el, to, fmt) {
    if (!el || !Number.isFinite(to)) return;
    const from = rolls.get(el) ?? (still ? to : 0), t0 = performance.now(); rolls.set(el, to);
    if (still || from === to) return put(el, fmt(to));
    const id = el._id = (el._id || 0) + 1;
    (function f(n) { if (el._id !== id) return; const k = clamp((n - t0) / 900); put(el, fmt(from + (to - from) * (1 - (1 - k) ** 4))); if (k < 1) requestAnimationFrame(f); })(t0);
  }

  // ---------- 1. the order book between liquidation and take profit ----------
  const BINS = 160, dc = $("#depth"); let book = null, shape = null, from = null, morph = 0, lines = null;
  async function loadBook() {
    if (!s?.pos) return;
    const p = { ...s.pos }, step = (p.tp - p.liq) / BINS; let bid = new Array(BINS).fill(0), ask = new Array(BINS).fill(0), mid;
    const now = Live.bins(p.liq, p.tp, BINS);
    if (now) { bid = [...now.bid]; ask = [...now.ask]; mid = now.mid; } else {  // the stream is not up yet, so ask once
    const raw = await get(CB + "/book?level=2"); mid = (+raw.bids[0][0] + +raw.asks[0][0]) / 2;
    for (const [px, sz] of raw.bids) { if (+px < p.liq) break; bid[Math.min(BINS - 1, Math.max(0, Math.floor((px - p.liq) / step)))] += px * sz; }
    for (const [px, sz] of raw.asks) { if (+px > p.tp) break; ask[Math.min(BINS - 1, Math.max(0, Math.floor((px - p.liq) / step)))] += px * sz; }
    }
    for (let i = BINS - 2; i >= 0; i--) bid[i] += bid[i + 1];
    for (let i = 1; i < BINS; i++) ask[i] += ask[i - 1];
    from = shape || { bid: bid.map(() => 0), ask: ask.map(() => 0) }; book = { bid, ask, mid }; lines = p; morph = performance.now();
    roll($("#bids"), bid[0], big); roll($("#asks"), ask[BINS - 1], big);
    put($("#dsay"), bid[0] > ask[BINS - 1] ? "More money is waiting to buy on the way down than to sell on the way up." : "More money is waiting to sell on the way up than to buy on the way down.");
    if (still) { shape = book; depth(); } else wake();
  }
  function depth() {
    if (!book || !dc) return false;
    const k = still ? 1 : clamp((performance.now() - morph) / 900), e = 1 - (1 - k) ** 4;
    shape = { bid: book.bid.map((v, i) => from.bid[i] + (v - from.bid[i]) * e), ask: book.ask.map((v, i) => from.ask[i] + (v - from.ask[i]) * e) };
    const [g, W, H] = pen(dc), base = H - 30, top = 34, max = Math.max(...book.bid, ...book.ask, ...from.bid, ...from.ask);
    const x = i => i / BINS * W, y = v => base - v / max * (base - top), m = (book.mid - lines.liq) / (lines.tp - lines.liq) * BINS;
    const area = (a, i0, i1) => { g.beginPath(); g.moveTo(x(i0), base); for (let i = Math.floor(i0); i < i1; i++) { g.lineTo(x(Math.max(i, i0)), y(a[i])); g.lineTo(x(Math.min(i + 1, i1)), y(a[i])); } g.lineTo(x(i1), base); g.closePath(); };
    area(shape.bid, 0, m); g.fill();
    g.save(); area(shape.ask, m, BINS); g.clip(); g.strokeStyle = "#6b7077"; g.beginPath(); for (let a = -H; a < W; a += 7) { g.moveTo(a, H); g.lineTo(a + H, 0); } g.stroke(); g.restore();
    area(shape.ask, m, BINS); g.lineWidth = 1.5; g.stroke();
    g.fillRect(0, base, W, 1); g.beginPath(); g.moveTo(x(m), 20); g.lineTo(x(m), base); g.setLineDash([2, 4]); g.stroke(); g.setLineDash([]);
    g.font = font(600); g.textAlign = "center"; g.fillText(`SOL ${sol(book.mid)}`, clamp(x(m), 45, W - 45), 13);
    g.font = font(); g.fillStyle = DIM; g.textAlign = "left"; g.fillText(`Liquidation ${sol(lines.liq)}`, 0, H - 9); g.textAlign = "right"; g.fillText(`Take profit ${sol(lines.tp)}`, W, H - 9);
    if (dc._x != null) { g.globalCompositeOperation = "difference"; g.fillStyle = FG; g.fillRect(dc._x, top, 1, base - top); g.globalCompositeOperation = "source-over"; }
    return k < 1;
  }
  if (dc) dc._redraw = depth;
  hover(dc, (px, _, w) => {
    if (!book) return ""; const i = clamp(Math.floor(px / w * BINS), 0, BINS - 1), p = lines.liq + (i + .5) / BINS * (lines.tp - lines.liq);
    return p < book.mid ? `${big(book.bid[i])} of buy orders between here (${sol(p)}) and the price` : `${big(book.ask[i])} of sell orders between the price and here (${sol(p)})`;
  });

  // ---------- 2. every trade as it happens ----------
  const SPAN = 90000, tc = $("#tape"); let tape = [], skew = null;
  function addTrade(px, sz, buy, t) { if (skew === null) skew = Date.now() - t; tape.push({ t, v: px * sz, buy }); }
  feed.onTrade = (px, sz, buy, t) => { skew = skew === null ? Date.now() - t : Math.min(skew, Date.now() - t); addTrade(px, sz, buy, t); Live.trade("Coinbase", px, sz, buy, t); wake(); };
  feed.onPrice = px => { Live.hit("Coinbase"); Live.price("Coinbase", px); };
  async function seedTape() { const got = await get(CB + "/trades?limit=500"); const old = got.map(x => ({ t: Date.parse(x.time), v: x.price * x.size, buy: x.side === "sell" })); const first = tape[0]?.t ?? Infinity; tape = [...old.filter(x => x.t < first).sort((a, b) => a.t - b.t), ...tape]; }
  function drawTape() {
    if (!tc) return false;
    const now = Date.now() - (skew ?? 0); while (tape.length && tape[0].t < now - SPAN) tape.shift();
    const [g, W, H] = pen(tc), mid = H / 2, max = Math.max(20000, ...tape.map(t => t.v));
    g.fillStyle = "#444"; g.fillRect(0, mid, W, 1); g.fillStyle = FG;
    for (const t of tape) {
      const age = (now - t.t) / SPAN, x = W - 4 - age * (W - 4), grow = still ? 1 : clamp((now - t.t) / 260), h = Math.max(2, Math.sqrt(t.v / max) * (mid - 6)) * grow;
      g.globalAlpha = clamp((1 - age) * 5);
      if (t.buy) { g.lineWidth = 1; g.strokeRect(x + .5, mid - 1 - h, 3, h); } else g.fillRect(x, mid + 2, 4, h);
    }
    g.globalAlpha = 1;
    return true;
  }
  hover(tc, (px, _, w) => { const now = Date.now() - (skew ?? 0), t = now - (w - 4 - px) / (w - 4) * SPAN, n = tape.reduce((a, b) => !a || Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a, null); return n && Math.abs(n.t - t) < 1500 ? `Someone ${n.buy ? "bought" : "sold"} ${n.v < .01 ? "less than a cent" : n.v < 10 ? "$" + n.v.toFixed(2) : usd(n.v)} of SOL, ${Math.max(0, Math.round((now - n.t) / 1000))}s ago` : ""; });
  function tapeTotals() { const b = sum(tape.filter(t => t.buy).map(t => t.v)), a = sum(tape.filter(t => !t.buy).map(t => t.v)); roll($("#tbuy"), b, big); roll($("#tsell"), a, big); }

  // ---------- 3. funding: what holding the position costs ----------
  const fc = $("#fund"); let fund = [];
  async function loadFunding() {
    const [ctx, hist] = await Promise.all([get(HL, { type: "metaAndAssetCtxs" }), get(HL, { type: "fundingHistory", coin: "SOL", startTime: Date.now() - 20 * 864e5 })]);
    const c = ctx[1][ctx[0].universe.findIndex(u => u.name === "SOL")];
    fund = hist.map(f => [f.time, +f.fundingRate]);
    roll($("#oi"), c.openInterest * c.markPx, big); roll($("#hvol"), +c.dayNtlVlm, big);
    if (s?.pos) {
      const size = s.pos.stake * RULES.leverage, day = c.funding * 24 * size, paid = sum(fund.filter(f => f[0] / 1000 >= s.pos.openedAt).map(f => f[1])) * size;
      roll($("#fday"), Math.abs(day), v => "$" + v.toFixed(2)); put($("#fdir"), day >= 0 ? "a day to stay open" : "a day earned by staying open");
      put($("#fsay"), `A ${usd(size)} position would have ${paid >= 0 ? "paid" : "earned"} $${Math.abs(paid).toFixed(2)} in funding since this trade opened. The simulated profit above leaves this out.`);
    }
    drawFund(); Kit.onFunding?.(fund);
  }
  function drawFund() {
    if (!fund.length || !fc) return;
    const [g, W, H] = pen(fc), hi = Math.max(0, ...fund.map(f => f[1])), lo = Math.min(0, ...fund.map(f => f[1])), y = v => 4 + (hi - v) / (hi - lo || 1) * (H - 8), w = W / fund.length;
    fund.forEach(([, v], i) => { const a = y(Math.max(0, v)), b = y(Math.min(0, v)); g.fillStyle = v >= 0 ? FG : "#777"; g.fillRect(i * w, a, w + .6, Math.max(1, b - a)); });
    g.fillStyle = "#777"; g.fillRect(0, y(0), W, 1);
    if (fc._x != null) { g.globalCompositeOperation = "difference"; g.fillStyle = FG; g.fillRect(fc._x, 0, 1, H); g.globalCompositeOperation = "source-over"; }
  }
  if (fc) fc._redraw = drawFund;
  hover(fc, (px, _, w) => { const f = fund[clamp(Math.floor(px / w * fund.length), 0, fund.length - 1)]; return f && `${new Date(f[0]).toLocaleString([], { month: "short", day: "numeric", hour: "numeric" })}: longs ${f[1] >= 0 ? "paid" : "got"} ${(Math.abs(f[1]) * 100).toFixed(4)}% an hour`; });

  // ---------- 4. real people being liquidated ----------
  const lc = $("#liqs"); let liqs = [], known = null;
  async function loadLiqs() {
    const j = await get(OKX + "liquidation-orders?instType=SWAP&uly=SOL-USDT&state=filled&limit=100");
    liqs = j.data.flatMap(d => d.details).map(d => ({ t: +d.ts, long: d.posSide === "long" || (d.posSide === "net" && d.side === "sell"), px: +d.bkPx, v: d.sz * d.bkPx })).sort((a, b) => a.t - b.t);
    if (!liqs.length) throw new Error("empty");
    const L = liqs.filter(l => l.long), hrs = (Date.now() - liqs[0].t) / 36e5;
    roll($("#llong"), sum(L.map(l => l.v)), big); roll($("#lshort"), sum(liqs.filter(l => !l.long).map(l => l.v)), big);
    put($("#lsay"), `The last ${liqs.length} SOL liquidations on OKX, over ${hrs < 1.5 ? "about an hour" : Math.round(hrs) + " hours"}.`);
    const key = l => l.t + "-" + l.v, seen = known; known = new Set(liqs.map(key));
    html($("#lrows"), liqs.slice(-5).reverse().map(l => `<li${seen && !seen.has(key(l)) ? ' class="new"' : ""}><span>${time(l.t / 1000)}</span><b>${l.long ? "Long" : "Short"}</b><span>at ${sol(l.px)}</span><span>${l.v < 10 ? "$" + l.v.toFixed(2) : usd(l.v)}</span></li>`).join(""));
    drawLiqs(); Kit.onLiqs?.(liqs);
  }
  function drawLiqs() {
    if (!liqs.length || !lc) return;
    const [g, W, H] = pen(lc), mid = H / 2, max = Math.max(...liqs.map(l => l.v)), a = liqs[0].t, b = Date.now();
    g.fillStyle = "#444"; g.fillRect(0, mid, W, 1); g.fillStyle = FG;
    for (const l of liqs) { const x = (l.t - a) / (b - a) * (W - 5), h = Math.max(2, Math.sqrt(l.v / max) * (mid - 4)); if (l.long) g.fillRect(x, mid + 2, 4, h); else g.strokeRect(x + .5, mid - 1 - h, 3, h); }
  }
  hover(lc, (px, _, w) => { if (!liqs.length) return ""; const a = liqs[0].t, t = a + px / (w - 5) * (Date.now() - a), n = liqs.reduce((p, q) => Math.abs(q.t - t) < Math.abs(p.t - t) ? q : p); return `${time(n.t / 1000)}: a ${n.long ? "long" : "short"} worth ${n.v < 10 ? "$" + n.v.toFixed(2) : usd(n.v)} was liquidated at ${sol(n.px)}`; });

  // ---------- the day in numbers, from the hourly candles ----------
  function dayStats() {
    const c = feed.list.slice(-24); if (c.length < 20) return;
    const chg = c.at(-1).close / c[0].open - 1;
    roll($("#chg"), chg * 100, v => (v < 0 ? "−" : "+") + Math.abs(v).toFixed(2) + "%");
    roll($("#rng"), (Math.max(...c.map(x => x.high)) / Math.min(...c.map(x => x.low)) - 1) * 100, v => v.toFixed(2) + "%");
  }

  // ---------- the flow strip: where the money is in the machine right now ----------
  function flow() {
    if (!s) return; const p = s.pos;
    roll($("#f1"), s.fees, usd); roll($("#f2"), s.wallet, usd); roll($("#f3"), p ? p.stake : 0, usd); roll($("#f4"), p ? p.stake * RULES.leverage : 0, usd);
    put($("#f5"), sol(s.price)); put($("#f5s"), p ? `${pct(1 - p.liq / s.price)} above liquidation` : "waiting for the next trade");
    roll($("#f6"), SUPPLY - s.supply, coins); put($("#f6s"), `coins, bought with ${usd(s.burnedUsd)} of profit at a ${usd(Sim.COIN_CAP)} market cap (assumed)`);
  }

  // ---------- running it ----------
  let raf = 0, taped = 0, settled = null;
  function wake() { if (!raf && !still) raf = requestAnimationFrame(loop); }
  function loop() { raf = 0; let more = false; const now = performance.now();
    // The book only needs drawing while it changes shape. The tape creeps about 12 pixels a second, so 30 redraws a second is plenty.
    if (inView.has(dc) && settled !== book) { if (depth()) more = true; else settled = book; }
    if (inView.has(tc)) { more = true; if (now - taped > 30) { taped = now; drawTape(); } }
    if (more && !document.hidden) wake();
  }
  // Once a panel has loaded, it only refreshes while it is on or near the screen.
  const near = new Map(), watch = new IntersectionObserver(es => es.forEach(e => near.set(e.target, e.isIntersecting)), { rootMargin: "80%" });
  const every = (fn, ms, el, who) => {
    let last = 0, busy = false;
    if (el) watch.observe(el);
    const go = async () => {
      if (busy || document.hidden || (el && last && !near.get(el)) || !feed.list.length || Date.now() - last < ms) return;
      busy = true;
      try { await fn(); last = Date.now(); el?.classList.remove("down"); if (who) { Kit.ok[who] = last; delete Kit.bad[who]; } } catch { if (who) Kit.bad[who] = Date.now(); last = Date.now() - ms + 8000; if (el) { el.classList.add("down"); el.dataset.down = `Can't reach ${who} right now. Trying again.`; } }
      busy = false;
    };
    setInterval(go, 1000); go();
  };
  // Each page has some of these panels, so only the ones present are loaded.
  [dc, tc].forEach(c => c && eye.observe(c));
  const fundBox = fc?.closest(".pane") ?? $("#oi")?.closest(".stats");
  if (dc) every(loadBook, 2000, dc.closest(".pane"), "Coinbase");
  if (fundBox) every(loadFunding, 60000, fundBox, "Hyperliquid");
  if (lc) every(loadLiqs, 30000, lc.closest(".pane"), "OKX");
  let seeded = false; if (tc) every(async () => { if (!seeded) { await seedTape(); seeded = true; } wake(); }, 5000, tc.closest(".pane"), "Coinbase");
  every(async () => { flow(); dayStats(); if (tc && near.get(tc.closest(".pane"))) { tapeTotals(); if (still) drawTape(); } }, 2000);
  for (const [c, f] of [[dc, depth], [tc, drawTape], [fc, drawFund], [lc, drawLiqs]]) if (c) new ResizeObserver(f).observe(c);
  Object.assign(Kit, { pen, roll, every, get, big, clamp, sum, font, still, HL, CB, OKX });
  document.addEventListener("visibilitychange", wake);
})();
