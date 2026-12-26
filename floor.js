// More live models for the app page: where trades happen, what selling would cost, the crowd,
// liquidations, the same trade on other coins, and which coins are moving. Data comes from live.js and terminal.js.
(() => {
  const { big, clamp, sum, every, get, still } = Kit, MIN = 60000, now = () => Date.now();
  const NAMES = ["Coinbase", "Kraken", "Bitstamp", "Gemini", "Binance", "Hyperliquid", "OKX", "Bybit", "Bitget", "Gate"], size = () => s?.pos ? s.pos.stake * RULES.leverage : 0;
  const move = (v, d = 2) => (v < 0 ? "−" : "+") + Math.abs(v).toFixed(d) + "%", kv = (root, list) => list.forEach(([k, v], i) => { let d = root.children[i]; if (!d) { d = root.appendChild(document.createElement("div")); d.append(document.createElement("dt"), document.createElement("dd")); } put(d.children[0], k); put(d.children[1], v); });
  Live.ladders();

  // ---------- data the models share ----------
  // Dollars bought and sold on each exchange, second by second
  const cells = NAMES.map(() => [0, 0]), sums = NAMES.map(() => []);
  Live.on("trade", (n, px, sz, buy) => { const i = NAMES.indexOf(n), v = px * sz; if (i < 0) return; cells[i][buy ? 0 : 1] += v; sums[i].push([now(), v]); });
  // What selling the whole position into each exchange's buy orders would cost right now
  const SELL = ["Coinbase", "Kraken", "Binance", "Hyperliquid", "OKX", "Bybit", "Bitget", "Gate"]; let costs = [];
  function priceOut() { const usd = size(); costs = usd ? SELL.map(n => Live.sell(n, usd)) : []; const ok = costs.map((c, i) => ({ ...c, n: SELL[i] })).filter(c => c.cost >= 0 && !c.short).sort((a, b) => a.cost - b.cost); if (!usd) put($("#sellsay"), "No position to sell until the next trade opens."); else if (ok.length > 1) put($("#sellsay"), `Selling all ${usd ? big(usd) : ""} at once. ${ok[0].n} is cheapest right now at $${ok[0].cost.toFixed(2)}, before trading fees. More slices means more orders used up.`); }
  // Liquidations from OKX and Bybit
  let liqs = []; const had = new Set(), addLiq = (t, long, v, fresh) => { const k = t + "-" + Math.round(v * 100); if (had.has(k)) return; had.add(k); liqs.push({ t, long, v, born: fresh ? performance.now() : 0 }); liqs.sort((a, b) => a.t - b.t); while (liqs.length > 110) liqs.shift(); };
  const was = Kit.onLiqs; Kit.onLiqs = l => { was?.(l); l.forEach(x => addLiq(x.t, x.long, x.v, false)); };
  Live.on("liq", (_, px, sz, long, t) => addLiq(t, long, px * sz, true));
  // How many of Bybit's SOL traders are long
  let crowd = null, oiHour = null;
  async function loadCrowd() {
    const B = "https://api.bybit.com/v5/market/", q = "?category=linear&symbol=SOLUSDT&", [r, o] = await Promise.all([get(B + "account-ratio" + q + "period=5min&limit=13"), get(B + "open-interest" + q + "intervalTime=5min&limit=13")]);
    const a = r.result.list, b = o.result.list; if (!a.length || !b.length) throw new Error("empty"); crowd = { long: Math.round(a[0].buyRatio * 100), was: Math.round(a.at(-1).buyRatio * 100), t: +a[0].timestamp }; oiHour = (b[0].openInterest / b.at(-1).openInterest - 1) * 100;
    put($("#crowdsay"), `Of every 100 accounts holding SOL futures on Bybit, ${crowd.long} are betting it goes up, like this trade. An hour ago it was ${crowd.was}.`);
  }
  every(loadCrowd, MIN, $("#crowd").closest(".pane"), "Bybit");
  // Five minutes of prices for the biggest coins
  const path = {};
  setInterval(() => { if (document.hidden) return; for (const c of Kit.perps?.() || []) { const p = path[c.n] ||= []; p.push([now(), c.n === "SOL" ? Live.px.Hyperliquid?.px || c.px : c.px]); while (p[0][0] < now() - 5 * MIN) p.shift(); } for (const q of sums) while (q.length && q[0][0] < now() - MIN) q.shift(); }, 1000);
  setInterval(() => { if (!document.hidden) priceOut(); }, 1000);

  // ---------- numbers ----------
  const px5 = []; const opened = now();
  function signals() {
    const f = n => Live.px[n]?.px, avg = l => { const v = l.map(f).filter(Boolean); return v.length ? sum(v) / v.length : null; }, spot = avg(["Coinbase", "Kraken", "Bitstamp", "Gemini"]), fut = avg(["OKX", "Bybit", "Bitget", "Gate"]), p = f("Coinbase") || s?.price, b = p && Live.bins(p * 0.995, p * 1.005, 1), usd = size();
    if (p) { px5.push([now(), p]); while (px5[0][0] < now() - 5 * MIN) px5.shift(); }
    const r = px5.slice(5).map((q, i) => Math.log(q[1] / px5[i][1])), hour = r.length > 55 ? Math.sqrt(sum(r.map(v => v * v)) / r.length * 720) * 100 : null, tilt = b && b.bid[0] + b.ask[0] ? b.bid[0] / (b.bid[0] + b.ask[0]) * 100 : null, last = liqs.filter(l => l.t > now() - 36e5), pay = usd && Kit.rate !== undefined ? Kit.rate * usd : null;
    kv($("#signals"), [
      ["Each $0.01 in SOL is worth", usd ? `$${(usd / s.pos.entry * 0.01).toFixed(2)}` : "–"], ["Next hourly funding, as it stands", pay === null ? "–" : `$${Math.abs(pay).toFixed(2)} ${pay >= 0 ? "to pay" : "to get"}`],
      ["Futures against US dollar spot", spot && fut ? move((fut / spot - 1) * 100, 3) : "–"], ["Orders within 0.5% that are buys", tilt === null ? "–" : `${Math.round(tilt)}%`],
      ["Usual move an hour, at this speed", hour === null ? "in a minute" : `±${hour.toFixed(2)}%`], ["Bybit positions over the last hour", oiHour === null ? "–" : move(oiHour)],
      ["Liquidated in the last hour", liqs.length ? (last.length ? `${big(sum(last.map(l => l.v)))}, ${plural(last.length, "trade")}` : "none") : "–"],
    ]);
  }
  setInterval(() => { if (!document.hidden) signals(); }, 1000); signals();

  if (!Stage.ok) return;
  const { T, mat, block, many, ground, mix, ease, damp } = Stage, PALE = 0xeceef0, GREY = 0x5f646b, bg = 0x1d1f22, sway = (t, k, a) => still ? 0 : Math.sin(t / k) * a;

  // ---------- 1. the trading floor: ten exchanges, forty seconds ----------
  Stage.view($("#floor"), { theme: "dark", bg, fov: 26, base: 2.6, build(v) {
    const { scene } = v, ROWS = 40, PITCH = 0.2, GAP = 1.5, FRONT = 3.2, geo = new T.BoxGeometry(1.12, 1, PITCH * 0.78); geo.translate(0, 0.5, 0); ground(v, 0);
    const X = i => (i - 4.5) * GAP, stuff = mat(0xffffff, { roughness: 0.5 }), a = new T.Color(GREY), b = new T.Color(PALE), c = new T.Color(), rows = Array.from({ length: ROWS }, () => { const m = many(geo, stuff, 10); for (let i = 0; i < 10; i++) m.setColorAt(i, a); m.visible = false; m.t = 0; scene.add(m); return m; });
    const lanes = many(block(1.24, 0.03, ROWS * PITCH + 0.3, 0.01, 1), mat(0x2a2d31), 10); for (let i = 0; i < 10; i++) lanes.put(i, X(i), 0, FRONT - ROWS * PITCH / 2, 1); lanes.castShadow = false; scene.add(lanes); let k = 0, took = performance.now();
    return (dt, t) => {
      const n = performance.now(); v.shoot([-1.8 + sway(t, 9, 1.2), 6.6, 14.6], [0, 0.25, 0.9], 0.8);
      if (n - took >= 1000) { took = Math.max(took + 1000, n - 1000); const r = rows[k++ % ROWS]; r.visible = true; r.t = took; for (let i = 0; i < 10; i++) { const [p, q] = cells[i], w = p + q; cells[i][0] = cells[i][1] = 0; r.put(i, X(i), 0, 0, 1, w ? clamp(Math.sqrt(w / 40000), 0.05, 1.5) * 2.2 : 0.02, 1); r.setColorAt(i, w ? c.copy(a).lerp(b, p / w) : a.clone().multiplyScalar(0.55)); } r.instanceColor.needsUpdate = true; }
      for (const r of rows) if (r.visible) { const age = n - r.t; r.position.z = FRONT - age / 1000 * PITCH; r.scale.y = still ? 1 : 0.02 + 0.98 * ease(clamp(age / 500)); if (age > ROWS * 1000 + 800) r.visible = false; }
      const small = v.w < 700; NAMES.forEach((name, i) => { v.label(name, X(i), 0, FRONT + 0.3, { size: small ? 11 : 14, dy: 18 + (small ? i % 3 * 15 : 0), w: 500 }); if (!small) v.label(big(sum(sums[i].map(q => q[1]))), X(i), 0, FRONT + 0.3, { size: 13, dy: 38, dim: true }); }); return true;
    };
  } });

  // ---------- 2. the cost of getting out, one tower an exchange ----------
  Stage.view($("#exit"), { theme: "dark", bg, fov: 27, base: 1.75, build(v) {
    const { scene, th } = v, S = 14, G = 1.34, X = i => (i - 3.5) * G, slabs = many(block(0.8, 1, 0.8, 0.04, 1), mat(0xffffff, { roughness: 0.4 }), S * 8), a = new T.Color(PALE), b = new T.Color(0x8c9198); ground(v, 0); for (let i = 0; i < S * 8; i++) slabs.setColorAt(i, i % 2 ? b : a); scene.add(slabs);
    const caps = SELL.map(() => { const r = Stage.rider(th); r.scale.setScalar(0.42); scene.add(r); return r; }), hs = SELL.map(() => 0.1); let top = 50;
    return (dt, t) => {
      v.shoot([3 + sway(t, 8, 1), 4.2, 14], [0, 1.35, 0], 0.7); const ok = costs.filter(c => c.cost >= 0); if (ok.length) top = damp(top, Math.max(5, ...ok.map(c => c.cost)), 1.5, dt); const small = v.w < 620;
      SELL.forEach((n, i) => { const c = costs[i], on = c?.cost >= 0, h = hs[i] = damp(hs[i], on ? 0.12 + c.cost / top * 2.7 : 0.05, 3, dt), k = on ? clamp(c.levels, 1, S) : 1, part = h / k; for (let j = 0; j < S; j++) { if (j < k) slabs.put(i * S + j, X(i), part * (j + 0.5), 0, on ? 1 : 0.7, part * 0.9, on ? 1 : 0.7); else slabs.put(i * S + j, 0, -99, 0, 0); }
        caps[i].visible = on; caps[i].position.set(X(i), h + 0.28 + (still ? 0 : Math.sin(t * 1.2 + i) * 0.03), 0); if (on) v.label(`${c.short ? "over " : ""}$${c.cost < 100 ? c.cost.toFixed(small ? 0 : 2) : Math.round(c.cost)}`, X(i), h + 0.55, 0, { w: 600, size: small ? 12 : 15, dy: -14 }); v.label(n, X(i), 0, 0.5, { dim: true, size: small ? 11 : 13, dy: 18 + (small ? i % 3 : i % 2) * 16 }); }); return true;
    };
  } });

  // ---------- 3. a hundred traders ----------
  Stage.view($("#crowd"), { theme: "dark", bg, fov: 25, base: 2.1, build(v) {
    const { scene } = v, W = 20, body = many(new T.CylinderGeometry(0.13, 0.21, 0.5, 18), mat(0xffffff, { roughness: 0.45 }), 100), head = many(new T.SphereGeometry(0.155, 18, 12), mat(0xffffff, { roughness: 0.45 }), 100), a = new T.Color(PALE), b = new T.Color(GREY), sideOf = new Array(100).fill(null), hop = new Array(100).fill(-9999); ground(v, 0); for (let i = 0; i < 100; i++) { body.setColorAt(i, b); head.setColorAt(i, b); } scene.add(body, head); let gap = 0;
    return (dt, t) => {
      v.shoot([2.4 + sway(t, 8, 1.2), 4.6, 13.5], [0, 0.35, 0], 0.7); const n = performance.now(), L = crowd?.long ?? 0; gap = damp(gap, crowd ? 1 : 0, 2, dt); if (!crowd) { v.label("Counting traders…", 0, 1, 0, { size: 16 }); }
      for (let i = 0; i < 100; i++) { const col = Math.floor(i / 5), row = i % 5, long = i < L; if (crowd && sideOf[i] !== long) { sideOf[i] = long; hop[i] = n + col * 18; body.setColorAt(i, long ? a : b); head.setColorAt(i, long ? a : b); body.instanceColor.needsUpdate = head.instanceColor.needsUpdate = true; }
        const h = clamp((n - hop[i]) / 520), y = (still ? 0 : Math.sin(h * Math.PI) * 0.6 + Math.max(0, Math.sin(t * 1.1 - col * 0.35)) * 0.05), x = (col - (W - 1) / 2) * 0.56 + (long ? -0.35 : 0.35) * gap, z = (row - 2) * 0.58 + (col % 2) * 0.14; body.put(i, x, 0.25 + y, z, 1); head.put(i, x, 0.62 + y, z, 1); }
      if (crowd) { const e = (L / 5 - W / 2) * 0.56; v.label(`${L} long`, (-W / 2 * 0.56 + e) / 2 - 0.35, 0.9, -1.2, { w: 600, size: 22, dy: -30 }); v.label(`${100 - L} short`, (W / 2 * 0.56 + e) / 2 + 0.35, 0.9, -1.2, { w: 600, size: 22, dy: -30 }); v.label(`Counted at ${time(crowd.t / 1000)}`, W / 2 * 0.56, 0, 1.6, { dim: true, size: 13, align: "right", dy: 24 }); } return true;
    };
  } });

  // ---------- 4. liquidations in a row, longs in front ----------
  Stage.view($("#pit"), { theme: "dark", bg, fov: 26, base: 2.15, build(v) {
    const { scene, th } = v, M = 110, m = many(block(1, 1, 1, 0.06, 1), mat(0xffffff, { roughness: 0.4 }), M), a = new T.Color(PALE), b = new T.Color(GREY), W = 11.5; for (let i = 0; i < M; i++) m.setColorAt(i, a); scene.add(m); const slab = new T.Mesh(block(W + 0.9, 0.4, 3.4, 0.06), mat(th.floor, { roughness: 0.3, envMapIntensity: 0.06 })); slab.position.y = -0.21; slab.receiveShadow = true; scene.add(slab); ground(v, -0.42);
    return (dt, t) => {
      v.shoot([-2.6 + sway(t, 8, 1), 4.4, 13.8], [0, 0.95, 0], 0.7); if (!liqs.length) { v.label("Waiting for liquidations…", 0, 1, 0, { size: 16 }); return true; }
      const t1 = now(), t0 = Math.min(liqs[0].t, t1 - 36e5), max = Math.max(...liqs.map(l => l.v)), n = performance.now(); let peak = liqs[0];
      for (let i = 0; i < M; i++) { const l = liqs[i]; if (!l) { m.put(i, 0, -99, 0, 0); continue; } if (l.v >= peak.v) peak = l; const f = l.born && !still ? clamp((n - l.born) / 700) : 1, h = Math.max(0.05, Math.sqrt(l.v / max) * 2.5); m.put(i, ((l.t - t0) / (t1 - t0) - 0.5) * W, h / 2 + (1 - f * f) * 4, l.long ? 0.75 : -0.75, 0.18, h, 0.5); m.setColorAt(i, l.long ? a : b); } m.instanceColor.needsUpdate = true;
      const X = q => ((q - t0) / (t1 - t0) - 0.5) * W; v.label(`${big(peak.v)} ${peak.long ? "long" : "short"}`, X(peak.t), 2.5, peak.long ? 0.75 : -0.75, { w: 600, size: 15, dy: -16 }); v.label(`${Math.round((t1 - t0) / 36e5)} hours ago`, -W / 2, -0.4, 1.7, { dim: true, size: 13, dy: 20, align: "left" }); v.label("Now", W / 2, -0.4, 1.7, { dim: true, size: 13, dy: 20, align: "right" }); return true;
    };
  } });

  // ---------- 5. eight lifts: the same 10x trade on eight coins, opened a day ago ----------
  Stage.view($("#lifts"), { theme: "dark", bg, fov: 27, base: 1.95, build(v) {
    const { scene, th } = v, G = 1.42, X = i => (i - 3.5) * G, H = 3.2, LQ = LIQ * 100, TP = RULES.takeProfit * 100, Y = c => (clamp(c, -LQ, TP) + LQ) / (LQ + TP) * H; ground(v, -0.3);
    const base = new T.Mesh(block(8 * G + 0.3, 0.28, 1.7, 0.05), mat(th.floor, { roughness: 0.3, envMapIntensity: 0.06 })); base.position.y = -0.15; base.receiveShadow = true; scene.add(base); const posts = many(block(0.035, H + 0.5, 0.035, 0.01, 1), mat(th.mid), 16), cap = many(block(1, 0.05, 0.9, 0.02, 1), mat(th.pale), 8), zero = many(block(0.9, 0.015, 0.03, 0.005, 1), mat(th.mid), 8); scene.add(posts, cap, zero); for (let i = 0; i < 8; i++) { posts.put(i * 2, X(i) - 0.5, (H + 0.5) / 2, -0.4, 1); posts.put(i * 2 + 1, X(i) + 0.5, (H + 0.5) / 2, -0.4, 1); cap.put(i, X(i), H + 0.52, 0, 1); zero.put(i, X(i), Y(0) + 0.24, -0.4, 1); }
    const cars = Array.from({ length: 8 }, () => { const r = Stage.rider(th); r.scale.setScalar(0.46); scene.add(r); return r; }), ys = new Array(8).fill(Y(0));
    return (dt, t) => {
      v.shoot([2.8 + sway(t, 9, 1), 3.4, 14.4], [0, 1.65, 0], 0.7); const list = Kit.perps?.() || [], small = v.w < 620; if (!list.length) v.label("Reading the biggest markets…", 0, 1.8, 0.6, { size: 16 });
      cars.forEach((r, i) => { const c = list[i]; r.visible = !!c; if (!c) return; const ch = (c.px / c.was - 1) * 100; ys[i] = damp(ys[i], Y(ch), 2.5, dt); r.position.set(X(i), ys[i] + 0.24, 0); r.rotation.y = still ? 0 : Math.sin(t * 0.5 + i) * 0.06; const out = ch <= -LQ ? "Lost" : ch >= TP ? "Won" : move(ch * RULES.leverage, 0); v.label(out, X(i), ys[i] + 0.5, 0.2, { w: 600, size: small ? 12 : 15, dy: -14 }); v.label(c.n, X(i), -0.3, 0.85, { w: 600, size: small ? 11 : 14, dy: 18 }); if (!small) v.label(move(ch), X(i), -0.3, 0.85, { dim: true, size: 13, dy: 36 }); }); return true;
    };
  } });

  // ---------- 6. five minutes of racing ----------
  Stage.view($("#race"), { theme: "dark", bg, fov: 27, base: 1.85, build(v) {
    const { scene, th } = v, L = 9.4, Z = i => (i - 3.5) * 0.74, lanes = many(block(L + 0.8, 0.04, 0.58, 0.015, 1), mat(0x2f3237, { roughness: 0.6 }), 8), pucks = many(new T.CylinderGeometry(0.25, 0.25, 0.24, 40), mat(0xffffff, { roughness: 0.3 }), 8), tails = many(new T.BoxGeometry(1, 0.03, 0.12), mat(0xffffff), 8), a = new T.Color(PALE), b = new T.Color(0x80858c); ground(v, -0.05); scene.add(lanes, pucks, tails); const start = new T.Mesh(block(0.04, 0.06, 8 * 0.74, 0.01), mat(th.pale)); start.position.y = 0.02; scene.add(start); for (let i = 0; i < 8; i++) { lanes.put(i, 0, 0, Z(i), 1); pucks.setColorAt(i, b); tails.setColorAt(i, b); } const xs = {}; let far = 0.1;
    return (dt, t) => {
      v.shoot([1.8 + sway(t, 9, 1.2), 8.6, 11.6], [0, 0, 0.1], 0.7); const list = Kit.perps?.() || [], d = list.map(c => { const p = path[c.n]; return p?.length > 1 ? (p.at(-1)[1] / p[0][1] - 1) * 100 : 0; }); far = damp(far, Math.max(0.03, ...d.map(Math.abs)), 1.4, dt); const small = v.w < 620;
      list.forEach((c, i) => { const x = xs[c.n] = damp(xs[c.n] ?? 0, clamp(d[i] / far, -1, 1) * L / 2 * 0.84, 3, dt), sol = c.n === "SOL"; pucks.put(i, x, 0.15, Z(i), 1); tails.put(i, x / 2, 0.035, Z(i), Math.max(0.01, Math.abs(x)), 1, 1); pucks.setColorAt(i, sol ? a : b); tails.setColorAt(i, sol ? a : b); const o = { w: sol ? 700 : 500, size: small ? 12 : 14, dim: !sol, plain: true }; v.label(c.n, -L / 2 - 0.5, 0.05, Z(i), { ...o, align: "right" }); v.label(move(d[i], 3), L / 2 + 0.5, 0.05, Z(i), { ...o, align: "left" }); }); pucks.instanceColor.needsUpdate = tails.instanceColor.needsUpdate = true;
      const p = path.SOL, m = p?.length > 1 ? (p.at(-1)[0] - p[0][0]) / MIN : 0; v.label(m > 4.9 ? "5 minutes ago" : m >= 1 ? `${Math.floor(m)} min ago` : "Since you opened this", 0, 0, Z(7) + 0.4, { dim: true, size: 13, dy: 18 }); return true;
    };
  } });
})();
