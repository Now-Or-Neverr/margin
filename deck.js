// The app page's live models and its second-by-second panels. All of it runs on the streams in live.js.
(() => {
  const { pen, roll, big, clamp, sum, font, still } = Kit, MIN = 60000;
  // ---------- one rolling minute of trades from every exchange ----------
  let last = [], biggest = null, opened = Date.now(); const track = [];
  Live.on("trade", (name, px, size, buy) => { const v = px * size; last.push({ t: Date.now(), v, buy, name }); if (!biggest || v > biggest.v) biggest = { v, name, buy }; });
  const minute = () => { const cut = Date.now() - MIN; let i = 0; while (i < last.length && last[i].t < cut) i++; if (i) last = last.slice(i); return last; };
  const fresh = () => Object.entries(Live.px).filter(([, p]) => Date.now() - p.t < 120000);
  const median = a => { const b = [...a].sort((x, y) => x - y), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
  const ORDER = ["Coinbase", "Kraken", "Bitstamp", "Gemini", "Binance", "Hyperliquid", "OKX", "Bybit", "Bitget", "Gate"];
  const kv = (root, list) => list.forEach(([k, v], i) => { let d = root.children[i]; if (!d) { d = root.appendChild(document.createElement("div")); d.append(document.createElement("dt"), document.createElement("dd")); } put(d.children[0], k); put(d.children[1], v); });

  if (Stage.ok) {
    const { T, mat, block, many, ground, mix, ease, damp } = Stage;
    Terrain($("#core"), { theme: "dark", tall: true });

    // ---------- buyers against sellers: a real balance ----------
    Stage.view($("#scale"), { theme: "dark", bg: 0x1d1f22, fov: 28, base: 1.55, build(v) {
      const { scene, th } = v, steel = mat(th.mid, { roughness: 0.3, metalness: 0.4 }), pale = mat(th.pale, { roughness: 0.3 }), add = (g, m, x, y, z, p = scene) => { const o = new T.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; p.add(o); return o; }; ground(v, 0);
      add(new T.CylinderGeometry(1.25, 1.35, 0.22, 56), steel, 0, 0.11, 0); add(new T.CylinderGeometry(0.09, 0.13, 3.3, 24), steel, 0, 1.8, 0); add(new T.CylinderGeometry(0.24, 0.24, 0.5, 32), pale, 0, 3.45, 0).rotation.x = Math.PI / 2;
      const beam = new T.Group(); beam.position.y = 3.45; scene.add(beam); add(block(7.6, 0.12, 0.2, 0.05), pale, 0, 0, 0, beam);
      const trays = [-1, 1].map(k => { const g = new T.Group(); scene.add(g); add(new T.CylinderGeometry(1.42, 1.3, 0.12, 56), steel, 0, 0, 0, g); for (const [x, z] of [[-1.2, 0], [1.2, 0]]) { const r = add(new T.CylinderGeometry(0.016, 0.016, 2.02, 8), steel, x / 2, 1, z, g); r.rotation.z = Math.atan2(x, 2) ; } g.k = k; return g; });
      const PER = 75, cubes = many(block(1, 1, 1, 0.09, 1), mat(0xffffff, { roughness: 0.38 }), PER * 2), spot25 = Array.from({ length: 25 }, (_, i) => [(i % 5 - 2) * 0.42, (Math.floor(i / 5) - 2) * 0.42]).sort((a, b) => Math.hypot(...a) - Math.hypot(...b)), hold = [new Array(PER).fill(null), new Array(PER).fill(null)], light = new T.Color(0xeceef0), dark = new T.Color(0x565b62); for (let i = 0; i < PER * 2; i++) cubes.setColorAt(i, i < PER ? light : dark); scene.add(cubes);
      Live.on("trade", (_, px, size, buy) => { const usd = px * size; if (usd < 1000) return; const h = hold[buy ? 0 : 1], i = h.findIndex(c => !c); if (i >= 0) h[i] = { t: performance.now(), s: clamp(Math.cbrt(usd / 1000) * 0.17, 0.17, 0.44), r: Math.random() * 0.5 }; });
      let tilt = 0;
      return (dt, t) => {
        const a = minute(), b = sum(a.filter(x => x.buy).map(x => x.v)), q = sum(a.filter(x => !x.buy).map(x => x.v)), lean = b + q ? (b - q) / (b + q) : 0; tilt = damp(tilt, lean * 0.24, 1.6, dt); beam.rotation.z = tilt;
        v.shoot([2.4 + (still ? 0 : Math.sin(t / 6) * 0.7), 4.6, 13.5], [0, 2.02, 0], 0.7); const now = performance.now();
        trays.forEach((g, k) => { g.position.set(g.k * 3.7 * Math.cos(tilt), 3.45 + g.k * 3.7 * Math.sin(tilt) - 2.05, 0);
          for (let i = 0; i < PER; i++) { const c = hold[k][i], id = k * PER + i; if (!c) continue; const age = now - c.t, f = clamp(age / 520), out = clamp((age - MIN) / 500), [x, z] = spot25[i % 25], y = Math.floor(i / 25) * 0.44, e = c.s * (1 - out) * clamp(f * 5); cubes.put(id, g.position.x + x, g.position.y + 0.07 + y + c.s / 2 + (1 - f * f) * 3, z, e, e, e, 0, c.r, 0); if (out >= 1) { hold[k][i] = null; cubes.put(id, 0, -99, 0, 0); } } });
        const small = v.w < 520; v.label(big(b), trays[0].position.x, trays[0].position.y - 0.1, 1.3, { w: 600, size: small ? 19 : 24, dy: 24 }); v.label("bought", trays[0].position.x, trays[0].position.y - 0.1, 1.3, { dim: true, dy: 46 });
        v.label(big(q), trays[1].position.x, trays[1].position.y - 0.1, 1.3, { w: 600, size: small ? 19 : 24, dy: 24 }); v.label("sold", trays[1].position.x, trays[1].position.y - 0.1, 1.3, { dim: true, dy: 46 });
        return true;
      };
    } });

    // ---------- ten exchanges around one price ----------
    Stage.view($("#ten"), { theme: "dark", bg: 0x1d1f22, fov: 28, base: 1.55, build(v) {
      const { scene, th } = v, W = 12, G = W / 10; ground(v, -2.2);
      const plane = new T.Mesh(block(W + 0.7, 0.04, 2.3, 0.02), mat(0xffffff, { transparent: true, opacity: 0.13, roughness: 0.1, depthWrite: false })); scene.add(plane);
      const puck = many(new T.CylinderGeometry(0.4, 0.4, 0.2, 48), mat(0xffffff, { roughness: 0.28 }), 10), stem = many(new T.CylinderGeometry(0.025, 0.025, 1, 10), mat(th.mid), 10), foot = many(new T.CylinderGeometry(0.3, 0.34, 0.1, 40), mat(th.mid, { roughness: 0.4 }), 10), spot = new T.Color(0xf2f3f4), fut = new T.Color(0x70757c);
      for (let i = 0; i < 10; i++) puck.setColorAt(i, i < 5 ? spot : fut); scene.add(puck, stem, foot); const ys = new Array(10).fill(0), beat = {}; let zoom = 20, mid = null; Live.on("price", (n, px, p) => { if (p.was !== px) beat[n] = performance.now(); });
      return (dt, t) => {
        const f = fresh(); v.shoot([-2.4 + (still ? 0 : Math.sin(t / 7) * 0.8), 3.1, 15.6], [0, -0.35, 0], 0.7); if (f.length) mid = median(f.map(([, p]) => p.px));
        const offs = ORDER.map(n => { const p = Live.px[n]; return p && mid && Date.now() - p.t < 120000 ? (p.px / mid - 1) * 100 : null; }), far = Math.max(0.03, ...offs.filter(o => o !== null).map(Math.abs)); zoom = damp(zoom, 1.45 / far, 1.2, dt);
        ORDER.forEach((n, i) => { const o = offs[i], x = (i + 0.5) * G - W / 2, y = ys[i] = damp(ys[i], (o ?? 0) * zoom, 5, dt), k = o === null ? 0.35 : 1 + 0.16 * Math.max(0, 1 - (performance.now() - (beat[n] || 0)) / 260), top = y + 2.2; foot.put(i, x, -2.15, 0, 1); stem.put(i, x, -2.2 + top / 2, 0, 1, top, 1); puck.put(i, x, y, 0, k, 1, k);
          const small = v.w < 620; v.label(n, x, -2.2, 0.5, { size: small ? 11 : 13, dim: true, dy: 18 + (small ? i % 3 : i % 2) * 16 }); if (o !== null) v.label((o < 0 ? "−" : "+") + Math.abs(o).toFixed(small ? 2 : 3), x, y, 0, { size: small ? 10 : 13, w: 600, dy: -26 }); });
        if (mid) v.label(`Middle price $${mid.toFixed(3)}`, W / 2, 2.4, 0, { size: 13, dim: true, align: "right" }); return true;
      };
    } });

    // ---------- Solana, slot by slot ----------
    $("#slot") && Live.on("slot", n => put($("#slot"), n.toLocaleString("en-US")));
    Stage.view($("#chain"), { theme: "dark", bg: 0x1d1f22, fov: 24, base: 2.2, build(v) {
      const { scene, th } = v, M = 64, m = many(block(0.5, 0.5, 0.5, 0.06, 2), mat(0xffffff, { roughness: 0.3 }), M), a = new T.Color(0xf0f1f2), b = new T.Color(0x5d6269), list = []; for (let i = 0; i < M; i++) m.setColorAt(i, a); scene.add(m); ground(v, -0.27);
      const belt = new T.Mesh(block(60, 0.05, 1.1, 0.02), mat(th.mid, { roughness: 0.6 })); belt.position.y = -0.29; belt.receiveShadow = true; scene.add(belt); let k = 0; const gaps = [];
      Live.on("slot", (n, t) => { const p = list.at(-1); if (p && n > p.n) { gaps.push((t - p.t) / (n - p.n)); if (gaps.length > 40) gaps.shift(); } const i = k++ % M; list.push({ n, t, i }); if (list.length > M) list.shift(); m.setColorAt(i, n >> 2 & 1 ? a : b); m.instanceColor.needsUpdate = true; });
      return (dt, t) => {
        v.shoot([1.2 + (still ? 0 : Math.sin(t / 6) * 0.5), 2, 8.6], [0, 0.45, 0], 0.4); const now = Date.now(), R = Math.max(2.4, v.aspect * 1.9 - 1.6); let x0 = 99;
        for (let j = list.length - 1; j >= 0; j--) { const c = list[j], f = ease(clamp((now - c.t) / 380)), x = Math.min(R - (now - c.t) / 1000 * 2.6, x0 - 0.56); x0 = x; m.put(c.i, x, (1 - f) * 1.6, 0, x < -R - 5 ? 0 : f, undefined, undefined, 0, (1 - f) * 1.2, 0); }
        const n = list.at(-1); if (n) { v.label(`Slot ${n.n.toLocaleString("en-US")}`, R + 0.3, 1, 0, { w: 600, size: 18, dy: -30, align: "right" }); if (gaps.length > 5) v.label(`${Math.round(sum(gaps) / gaps.length)} ms each`, R + 0.3, 1, 0, { dim: true, dy: -8, align: "right" }); } else v.label("Waiting for the next slot…", 0, 0.5, 0, { size: 16 }); return true;
      };
    } });
  }

  // ---------- the last five minutes, twice a second ----------
  const sc = $("#sec"), SPAN = 5 * MIN;
  function second() {
    const f = fresh(); if (!f.length) return; track.push({ t: Date.now(), m: median(f.map(([, p]) => p.px)), p: Object.fromEntries(f.map(([n, p]) => [n, p.px])) }); while (track[0].t < Date.now() - SPAN) track.shift();
  }
  function drawSec() {
    if (track.length < 3) return; const [g, W, H] = pen(sc), R = W - 74, B = H - 22, t1 = Date.now(), t0 = Math.max(t1 - SPAN, Math.min(opened, t1 - MIN)); let lo = Infinity, hi = -Infinity; for (const q of track) for (const n in q.p) { lo = Math.min(lo, q.p[n]); hi = Math.max(hi, q.p[n]); }
    const pad = Math.max((hi - lo) * 0.12, 0.01), x = t => (t - t0) / (t1 - t0) * R, y = p => 6 + (hi + pad - p) / (hi - lo + pad * 2) * (B - 12); g.lineJoin = "round"; g.save(); g.beginPath(); g.rect(0, 0, R + 1, B + 4); g.clip();
    g.strokeStyle = "#5b5f65"; g.lineWidth = 1; for (const n of ORDER) { g.beginPath(); let on = false; for (const q of track) { const p = q.p[n]; if (p === undefined) { on = false; continue; } g[on ? "lineTo" : "moveTo"](x(q.t), y(p)); on = true; } g.stroke(); }
    g.strokeStyle = "#fff"; g.lineWidth = 2.5; g.beginPath(); track.forEach(q => g.lineTo(x(q.t), y(q.m))); g.stroke(); g.restore();
    const m = track.at(-1).m; g.textBaseline = "middle"; g.textAlign = "left"; g.font = font(600, 14); g.fillText("$" + m.toFixed(3), R + 8, clamp(y(m), 8, B - 8)); g.fillStyle = "#a2a5aa"; g.font = font(400, 13); g.fillText("$" + hi.toFixed(2), R + 8, y(m) < 24 ? 32 : 8); if (y(m) < B - 24) g.fillText("$" + lo.toFixed(2), R + 8, B - 6); g.textAlign = "left"; g.fillText(`${Math.max(1, Math.round((t1 - t0) / MIN))} min ago`, 0, H - 7); g.textAlign = "right"; g.fillText("Now", R, H - 7);
    if (sc._x != null && sc._x < R) { g.fillStyle = "#8a8e94"; g.fillRect(sc._x, 0, 1, B); }
  }
  sc._redraw = drawSec; new ResizeObserver(drawSec).observe(sc);
  hover(sc, (x, _, w) => { if (track.length < 3) return ""; const t1 = Date.now(), t0 = Math.max(t1 - SPAN, Math.min(opened, t1 - MIN)), t = t0 + x / (w - 74) * (t1 - t0), q = track.reduce((a, b) => Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a), v = Object.values(q.p); return `${new Date(q.t).toLocaleTimeString()}: middle $${q.m.toFixed(3)}, ${v.length} exchanges within $${(Math.max(...v) - Math.min(...v)).toFixed(3)}`; });

  // ---------- the market's pulse ----------
  const signedPct = v => (v < 0 ? "−" : "+") + Math.abs(v).toFixed(3) + "%";
  function pulse() {
    const a = minute(), v = sum(a.map(x => x.v)), m = track.at(-1)?.m, ago = ms => { const t = Date.now() - ms; if (!track.length || track[0].t > t + 3000) return null; return track.find(q => q.t >= t)?.m; }, one = ago(MIN), f = fresh().map(([, p]) => p.px), px = Live.px.Coinbase?.px || s?.price;
    const b = px && Live.bins(px * 0.99, px * 1.01, 1), full = Date.now() - opened > MIN;
    kv($("#pulse"), [
      [full ? "Trades in the last minute" : "Trades since you opened this", a.length.toLocaleString("en-US")], [full ? "Traded in the last minute" : "Traded since you opened this", big(v)], ["Average trade", a.length ? big(v / a.length) : "–"],
      ["Biggest since you opened this", biggest ? `${big(biggest.v)} ${biggest.buy ? "buy" : "sell"}, ${biggest.name}` : "–"], ["SOL over the last minute", one && m ? signedPct((m / one - 1) * 100) : "in a minute"],
      ["Cheapest to dearest exchange", f.length > 1 ? `$${(Math.max(...f) - Math.min(...f)).toFixed(3)}` : "–"], ["Buy orders within 1%", b ? big(b.bid[0]) : "–"], ["Sell orders within 1%", b ? big(b.ask[0]) : "–"], ["Best buy to best sell, Coinbase", b ? `$${b.gap.toFixed(3)}` : "–"],
    ]);
    put($("#tpm"), a.length.toLocaleString("en-US"));
  }

  // ---------- how fast the data is coming in ----------
  const fc = $("#rate"), was = {}, speed = {}; let rateAt = Date.now();
  function feeds() {
    const now = Date.now(), dt = (now - rateAt) / 1000; rateAt = now; const root = $("#feeds"), names = [...ORDER, "Solana"];
    for (const n of names) { const c = Live.count[n] || 0; speed[n] = (speed[n] ?? 0) * 0.7 + (c - (was[n] || 0)) / dt * 0.3; was[n] = c; } const top = Math.max(1, ...names.map(n => speed[n]));
    names.forEach((n, i) => { let li = root.children[i]; if (!li) { li = root.appendChild(document.createElement("li")); li.append(document.createElement("span"), document.createElement("i"), document.createElement("b")); } li.children[1].style.setProperty("--w", speed[n] / top); put(li.children[0], n); put(li.children[2], speed[n].toFixed(1)); });
    const r = Live.seconds, avg = sum(r.slice(-5)) / Math.max(1, Math.min(5, r.length)); roll($("#mps"), avg, v => Math.round(v).toLocaleString("en-US")); put($("#mps2"), Math.round(avg).toLocaleString("en-US"));
    if (r.length) { const [g, W, H] = pen(fc), max = Math.max(...r, 1), w = W / 90; r.forEach((v, i) => { g.fillStyle = i === r.length - 1 ? "#fff" : "#70757c"; const h = v / max * (H - 2); g.fillRect(W - (r.length - i) * w, H - h, w * 0.68, h); }); }
  }
  Live.bookStream(); Live.exchanges(); Live.solana();
  setInterval(() => { if (document.hidden) return; second(); }, 500);
  let n = 0; setInterval(() => { if (document.hidden) return; if (n++ % 2 === 0) { pulse(); feeds(); } drawSec(); }, 500);
  document.fonts.ready.then(drawSec);
})();
