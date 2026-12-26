// The live order book as a landscape. Left to right is price, from liquidation to take profit.
// Front to back is time: a new row every second. Height is the money waiting at that price.
const Terrain = Stage.ok ? (canvas, { theme, tall = false, say }) => {
  const { T, mat, clamp, ease, damp, mix } = Stage, N = 60, ROWS = 30, WIDE = 15, PITCH = 0.36, FRONT = 3.4, CELL = WIDE / N, EVERY = 1000;
  return Stage.view(canvas, { theme, fov: 30, base: tall ? 1.8 : 1.95, build(v) {
    const { scene, th } = v, geo = new T.BoxGeometry(CELL * 0.8, 1, PITCH * 0.74); geo.translate(0, 0.5, 0);
    const buyC = new T.Color(theme === "dark" ? 0xe9ebee : 0x26282b), sellC = new T.Color(theme === "dark" ? 0x5a5f66 : 0xc3c7cb), stuff = mat(0xffffff, { roughness: 0.55 });
    const rows = Array.from({ length: ROWS }, () => { const m = Stage.many(geo, stuff, N); for (let i = 0; i < N; i++) m.setColorAt(i, buyC); m.visible = false; m.t = 0; scene.add(m); return m; });
    Stage.ground(v, 0);
    // The two ends: a black wall where the trade dies, an open frame where it wins.
    const wall = new T.Mesh(Stage.block(0.34, 2.6, ROWS * PITCH + 0.6, 0.05), mat(th.floor, { roughness: 0.3, envMapIntensity: 0.06 })); wall.position.set(-WIDE / 2 - 0.4, 1.3, FRONT - ROWS * PITCH / 2); wall.castShadow = true; scene.add(wall);
    const frame = new T.Group(), rod = mat(th.pale, { roughness: 0.25 }), L = ROWS * PITCH + 0.6;
    for (const [y, z, h, d] of [[1.3, 0, 2.6, 0.1], [1.3, -L, 2.6, 0.1], [2.6, -L / 2, 0.1, L + 0.1], [0.05, -L / 2, 0.1, L + 0.1]]) { const b = new T.Mesh(Stage.block(0.1, h, d, 0.03), rod); b.position.set(0, y, z); b.castShadow = true; frame.add(b); }
    frame.position.set(WIDE / 2 + 0.4, 0, FRONT + 0.3); scene.add(frame);
    // The trade itself, sliding along the front as the price moves
    const ride = Stage.rider(th); ride.scale.setScalar(0.62); ride.rotation.y = -Math.PI / 2; ride.position.set(0, 0.95, FRONT + 1.5); scene.add(ride);
    const beam = new T.Mesh(new T.BoxGeometry(0.03, 1, 0.03), new T.MeshBasicMaterial({ color: th.solid, transparent: true, opacity: 0.55 })); scene.add(beam);
    const post = new T.Mesh(Stage.block(0.05, 1, 0.05, 0.015), mat(th.mid)); post.position.set(0, 0.5, FRONT + 0.6); scene.add(post);
    // Every trade on every exchange lands in front of the price it happened at
    const drops = Stage.many(Stage.block(1, 1, 1, 0.12, 1), mat(0xffffff, { roughness: 0.35 }), 48), live = []; for (let i = 0; i < 48; i++) drops.setColorAt(i, buyC); scene.add(drops); let slot = 0;
    Live.on("trade", (_, px, size, buy) => { if (document.hidden || !v.seen || Stage.still) return; const usd = px * size; if (usd < 50) return; const i = slot++ % 48; live[i] = { t: performance.now(), s: clamp(Math.cbrt(usd) / 90, 0.07, 0.5), x: (Math.random() - 0.5) * 1.5, z: Math.random() * 0.7, buy }; drops.setColorAt(i, buy ? buyC : sellC); drops.instanceColor.needsUpdate = true; });

    let head = 0, took = 0, range = null, scale = 0, data = null, hot = -1, x = null;
    // Between trades the view stays centred on the price when the last one closed.
    const span = () => { const p = s?.pos; return p ? p : range?.idle ? range : s?.price ? { ...levels(s.price), idle: true } : null; };
    const at = px => ((px - range.liq) / (range.tp - range.liq) - 0.5) * WIDE;
    function sample() {
      const p = span(); if (!p) return; const b = Live.bins(p.liq, p.tp, N); if (!b) return;
      if (!range || Math.abs(range.liq - p.liq) > 1e-6) { rows.forEach(r => { r.visible = false; }); x = null; range = { liq: p.liq, tp: p.tp, entry: p.entry, idle: p.idle }; }
      const all = [...b.bid, ...b.ask].filter(a => a > 0).sort((a, c) => a - c), top = all[Math.floor(all.length * 0.96)] || 1; scale = scale ? mix(scale, top, 0.08) : top; data = b;
      const r = rows[head++ % ROWS]; r.visible = true; r.t = performance.now();
      for (let i = 0; i < N; i++) { const val = b.bid[i] + b.ask[i], buy = b.bid[i] >= b.ask[i]; r.put(i, (i + 0.5) * CELL - WIDE / 2, 0, 0, 1, val ? clamp(Math.sqrt(val / scale), 0.02, 1.25) * 2.7 : 0.01, 1); r.setColorAt(i, buy ? buyC : sellC); }
      r.instanceColor.needsUpdate = true; say?.(b, p);
    }
    const plane = new T.Plane(new T.Vector3(0, 0, 1), -FRONT);
    canvas.addEventListener("pointermove", e => { const h = new T.Vector3(); if (!range || !v.ray(e.clientX, e.clientY).ray.intersectPlane(plane, h)) return; const i = Math.floor((h.x + WIDE / 2) / CELL); hot = h.y > -0.3 && h.y < 4 && i >= 0 && i < N ? i : -1; if (Stage.still) v.poke(); });
    canvas.addEventListener("pointerleave", () => { hot = -1; });

    return dt => {
      const now = performance.now(); if (now - took > (Stage.still ? 1900 : EVERY)) { took = now; sample(); }
      const wide = v.aspect > 1.25, sw = Stage.still ? 0 : Math.sin(now / 9000) * 0.9;
      v.shoot(tall && wide ? [1.6 + sw, 7.9, 17.2] : [1.6 + sw, 7.2, 17], tall && wide ? [0, 1.75, 0] : [0, 1.1, 0]);
      for (const r of rows) if (r.visible) { const a = now - r.t; r.position.z = FRONT - a / EVERY * PITCH; r.scale.y = Stage.still ? 1 : 0.02 + 0.98 * ease(clamp(a / 700)); if (a > EVERY * ROWS + 900) r.visible = false; }
      if (!range) { v.label("Opening the live order book…", 0, 1.4, 0, { size: 16 }); ride.visible = beam.visible = post.visible = false; return true; }
      const px = Live.px.Coinbase?.px || s.price, goal = clamp(at(px), -WIDE / 2, WIDE / 2); x = x === null ? goal : damp(x, goal, 5, dt);
      const open = !!s.pos; ride.visible = post.visible = open; beam.visible = true;
      ride.position.x = x; ride.position.y = 0.95 + (Stage.still ? 0 : Math.sin(now / 1100) * 0.05); beam.scale.y = 3.9; beam.position.set(x, 1.95, FRONT + 0.32);
      if (range.entry) post.position.x = at(range.entry);
      for (let i = 0; i < 48; i++) { const d = live[i]; if (!d) continue; const a = (now - d.t) / 1000, fall = clamp(a / 0.55), gone = clamp((a - 2.6) / 0.6); drops.put(i, x + d.x, d.s / 2 + (1 - fall * fall) * 4.2, FRONT + 0.8 + d.z, d.s * (1 - gone) * clamp(a * 12)); if (gone >= 1) live[i] = null; }
      v.label(`${range.idle ? pct(LIQ, 0) + " lower," : "Liquidation"} ${sol(range.liq)}`, -WIDE / 2 - 0.3, 0, FRONT + 0.3, { w: 600, dy: 22, align: v.w < 700 ? "left" : "center" }); v.label(`${range.idle ? pct(RULES.takeProfit, 0) + " higher," : "Take profit"} ${sol(range.tp)}`, WIDE / 2 + 0.3, 0, FRONT + 0.3, { w: 600, dy: 22, align: v.w < 700 ? "right" : "center" });
      v.label(`SOL ${sol(px)}`, x, 3.9, FRONT + 0.32, { w: 600, dy: -14, size: v.w < 700 ? 15 : 18 });
      if (open && v.w > 700 && Math.abs(at(range.entry) - x) > 0.9) v.label(`Entry ${sol(range.entry)}`, at(range.entry), 1.15, FRONT + 0.6, { dim: true, size: 13 });
      if (v.w > 900) v.label("30 seconds ago", WIDE / 2 + 0.7, 0.1, FRONT - ROWS * PITCH, { dim: true, size: 13, align: "right", dy: 16 });
      if (hot >= 0 && data) { const p0 = range.liq + (hot + 0.5) / N * (range.tp - range.liq), val = data.bid[hot] + data.ask[hot]; v.label(`${Kit.big(val)} to ${data.bid[hot] >= data.ask[hot] ? "buy" : "sell"} around ${sol(p0)}`, (hot + 0.5) * CELL - WIDE / 2, 0.1, FRONT + 0.4, { w: 600, dy: 26 }); }
      return true;
    };
  } });
} : null;
