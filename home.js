// The main page's 3D scenes: the open trade, the story of one trade, and a year of trades.
if (Stage.ok) (() => {
  const { T, mat, clamp, mix, ease, damp } = Stage;

  // ---------- 1. the open trade: the real price path between a glass ceiling and a black floor ----------
  const TOP = 5, HEAD = 5, TAIL = -2;
  Stage.view($("#hero"), { theme: "light", fov: 30, base: 1.45, build(v) {
    const { scene, th } = v;
    Stage.ground(v, -0.62);
    const real = new T.Group(); scene.add(real);
    const floor = new T.Mesh(Stage.block(9.9, 0.6, 5, 0.08, 3), mat(th.floor, { roughness: 0.25, envMapIntensity: 0.025})); floor.position.set(2, -0.31, 0); floor.receiveShadow = true; scene.add(floor);
    const lid = new T.Mesh(Stage.block(9.4, 0.07, 3, 0.03), mat(0xffffff, { transparent: true, opacity: 0.34, roughness: 0.08, envMapIntensity: 1, depthWrite: false })); lid.position.set(2, TOP, 0); scene.add(lid);
    const rail = mat(th.solid, { roughness: 0.3 }); for (const z of [-1.5, 1.5]) { const b = new T.Mesh(Stage.block(9.4, 0.05, 0.05, 0.02), rail); b.position.set(2, TOP, z); b.castShadow = true; scene.add(b); }
    const skin = mat(th.solid, { roughness: 0.34 }), ride = Stage.rider(th); real.add(ride);
    const strip = new T.Mesh(new T.BufferGeometry(), skin); strip.castShadow = true; strip.receiveShadow = true; real.add(strip);
    const drop = new T.Mesh(new T.BoxGeometry(0.025, 1, 0.025), new T.MeshBasicMaterial({ color: th.solid })); scene.add(drop);
    // Real trades from ten exchanges: buys push up from below, sells press down from above.
    const M = 40, bits = Stage.many(Stage.block(1, 1, 1, 0.12, 1), mat(0xffffff, { roughness: 0.35 }), M), fly = [], white = new T.Color(th.pale), black = new T.Color(th.solid); let slot = 0; for (let i = 0; i < M; i++) bits.setColorAt(i, white); scene.add(bits);
    Live.on("trade", (_, px, size, buy) => { const usd = px * size; if (usd < 50 || document.hidden || !v.seen || Stage.still) return; const i = slot++ % M; fly[i] = { t: performance.now(), s: clamp(Math.cbrt(usd) / 100, 0.06, 0.42), a: Math.random() * 6.28, r: 0.2 + Math.random() * 1.1, buy }; bits.setColorAt(i, buy ? white : black); bits.instanceColor.needsUpdate = true; });

    let y = null, key = "", grown = Stage.still ? 1 : 0;
    const Y = px => clamp((px - s.pos.liq) / (s.pos.tp - s.pos.liq), 0, 1) * TOP;
    function path() {
      const p = s.pos, now = Date.now() / 1000, L = priceLine(p), k = p.n + ":" + L.length + ":" + Math.floor(now / 20) + ":" + s.price; if (k === key) return; key = k;
      const span = Math.max(now - p.openedAt, 6 * HOUR), X = t => HEAD - 0.6 - (now - t) / span * (HEAD - 0.6 - TAIL), n = Math.ceil(L.length / 220);
      const pts = L.filter((_, i) => i % n === 0).map(([t, c]) => [X(t), Y(c)]).filter((a, i, all) => !i || a[0] - all[i - 1][0] > 0.004); pts.push([HEAD, Y(s.price)]);
      const g = Stage.ribbon(pts, 1, 0.06); strip.geometry.dispose(); strip.geometry = g; g.steps = pts.length - 1;
    }
    return (dt, t) => {
      const wide = v.aspect > 1.15, sc = clamp(scrollY / innerHeight), sway = Math.sin(t / 7) * 0.5;
      v.shoot(wide ? [0.6 + sway + sc * 3, 4.9 + sc * 3.4, 20.5 - sc * 2] : [3.6 + sway, 4.4, 15.5], wide ? [-1.25 + sc * 1.4, 2.3 - sc * 0.6, 0] : [2, 2.5, 0]);
      const on = !!s?.pos; real.visible = drop.visible = bits.visible = on; if (!on) return true;
      path(); grown = Math.min(1, grown + dt / 1.8); const g = strip.geometry; g.setDrawRange(0, Math.ceil(ease(grown) * g.steps) * 24);
      const goal = Y(Live.px.Coinbase?.px || s.price); y = y === null ? goal : damp(y, goal, 4, dt);
      const lift = y + 0.62 + (Stage.still ? 0 : Math.sin(t * 0.9) * 0.05), show = ease(clamp(grown * 2 - 1)); ride.position.set(HEAD, lift, 0); ride.scale.setScalar(Math.max(0.001, show * 1.05)); ride.spread(0.19 + (Stage.still ? 0 : Math.sin(t * 0.7) * 0.018)); ride.rotation.y = 0.12 + Math.sin(t * 0.35) * 0.05;
      drop.position.set(HEAD, y / 2, 0.8); drop.scale.y = Math.max(0.01, y);
      const now = performance.now(); for (let i = 0; i < M; i++) { const f = fly[i]; if (!f) continue; const a = (now - f.t) / 1100, e = clamp(a), k = e * e, r = f.r * (1 - k * 0.8); bits.put(i, HEAD + Math.cos(f.a) * r, f.buy ? mix(0.1, lift - 0.4, k) : mix(TOP + 0.6, lift + 0.4, k), Math.sin(f.a) * r, f.s * clamp(a * 6) * (1 - clamp(a - 0.85, 0, 0.15) / 0.15), undefined, undefined, a * 2, a * 3); if (a >= 1) { bits.put(i, 0, -99, 0, 0); fly[i] = null; } }
      const p = s.pos, small = v.w < 700, end = 6.6;
      v.label(`Take profit ${sol(p.tp)}`, end, TOP, 1.5, { w: 600, align: "right", dy: -16 }); v.label(`Liquidation ${sol(p.liq)}`, end, 0, 3, { w: 600, align: "right", color: "#fff", plain: true, dy: -14, size: small ? 13 : 14 });
      v.label(sol(Live.px.Coinbase?.px || s.price), HEAD, lift + 0.62, 0, { w: 600, size: small ? 18 : 22, dy: -16 });
      v.label(`${pct(1 - p.liq / s.price)} left`, HEAD, y * 0.45, 0.8, { align: "left", dx: 12 });
      if (v.w > 900) v.label(`Entry ${sol(p.entry)}`, TAIL, Y(p.entry), 0.5, { dim: true, align: "left", dx: -6, dy: -16 });
      return true;
    };
  } });

  // ---------- 2. how one trade works, as a pure function of story time ----------
  window.Story3D = ({ RULES, N, STAKE_N, PROFIT_N, NEXT_N, UNIT, STAKE, PROFIT, TP, LIQ, FORK, WIN, LOSS, seg, stagger, hash, valueAt, pnl, money }) => canvas => {
    const X0 = 0.4, X1 = 6.8, LOW = -2.5, HIGH = 3.2, BASE = -3.3, P = 0.5, S = 0.43, lev = RULES.leverage;
    const cx = u => mix(X0, X1, u), cy = p => mix(LOW, HIGH, (p + LIQ) / (TP + LIQ));
    // Camera marks: story time, position, look-at
    const CAM = [[0, [4, 2.6, 14.5], [2.2, -0.9, 0]], [1, [4, 2.6, 14.5], [2.2, -0.9, 0]], [1.7, [2.2, 2.4, 15], [1.6, -1.2, 0]], [2.7, [6.8, 3, 15.5], [2.4, -1.1, 0]], [3.4, [3.6, 2.6, 18], [2.4, 0.1, 0]], [4.4, [5, 2.8, 17.5], [2.4, 0.1, 0]], [5.3, [0.6, 2.8, 17], [1.8, 0, 0]], [6.1, [3.6, 2.6, 18], [2.4, 0.1, 0]], [6.9, [6.2, 3.2, 16.5], [2.7, -0.4, 0]], [7.6, [3.6, 3, 18.5], [2, 0, 0]], [9, [3.6, 3, 18.5], [2, 0, 0]]];
    const v = Stage.view(canvas, { theme: "light", fov: 32, base: 1.35, build(v) {
      const { scene, th } = v; Stage.ground(v, BASE);
      const cubes = Stage.many(Stage.block(1, 1, 1, 0.1, 2), mat(th.solid, { roughness: 0.32 }), N); scene.add(cubes);
      const disc = new T.CylinderGeometry(0.5, 0.5, 0.16, 36), tokens = Stage.many(disc, mat(th.pale, { roughness: 0.25, metalness: 0.1 }), 12), coinsM = Stage.many(disc, mat(th.solid, { roughness: 0.3 }), PROFIT_N), profit = Stage.many(Stage.block(1, 1, 1, 0.1, 2), mat(th.solid, { roughness: 0.32 }), PROFIT_N); scene.add(tokens, coinsM, profit);
      const lent = Stage.many(Stage.block(0.52, 1.55, 1.55, 0.05), mat(th.glass, { transparent: true, opacity: th.glassA, roughness: 0.12, envMapIntensity: 1.1, depthWrite: false }), lev - 1); scene.add(lent);
      const slab = new T.Mesh(Stage.block(8.4, 0.8, 4.4, 0.07, 3), mat(th.floor, { roughness: 0.14, envMapIntensity: 0.025 })); slab.receiveShadow = true; scene.add(slab);
      const lid = new T.Group(), pane = new T.Mesh(Stage.block(8.4, 0.06, 2.4, 0.025), mat(0xffffff, { transparent: true, opacity: 0.4, roughness: 0.08, depthWrite: false })); lid.add(pane); for (const z of [-1.2, 1.2]) { const b = new T.Mesh(Stage.block(8.4, 0.05, 0.05, 0.02), mat(th.solid)); b.position.z = z; b.castShadow = true; lid.add(b); } scene.add(lid);
      const line = c => c.map(([u, p]) => [cx(u), cy(p)]), wire = (c, o = {}) => { const m = new T.Mesh(Stage.ribbon(line(c), 0.8, 0.06), mat(th.solid, { roughness: 0.34, ...o })); m.castShadow = !o.transparent; m.steps = c.length - 1; scene.add(m); return m; };
      const win = wire(WIN), loss = wire(LOSS), ghost = wire(WIN, { transparent: true, opacity: 0.13, depthWrite: false }), upto = (m, u) => m.geometry.setDrawRange(0, Math.round(clamp(u) * m.steps) * 24);
      const ride = Stage.rider(th); scene.add(ride);
      const rings = [0, 1, 2].map(() => { const m = new T.Mesh(new T.TorusGeometry(1, 0.012, 6, 72), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true })); m.rotation.x = Math.PI / 2; m.position.set(cx(1), LOW + 0.02, 0); scene.add(m); return m; });
      v.T = 0;
      return () => {
        const t = v.T; { let i = 1; while (i < CAM.length - 1 && CAM[i][0] < t) i++; const a = CAM[i - 1], b = CAM[i], k = ease(clamp((t - a[0]) / (b[0] - a[0]))), wide = v.aspect > 1.15, l = a[2].map((q, j) => mix(q, b[2][j], k)), sh = wide ? -3.1 : 0.2, up = wide ? -0.35 : 1.7, far = wide ? 1.2 : 1; v.shoot(a[1].map((q, j) => l[j] + (mix(q, b[1][j], k) - l[j]) * far + (j === 0 ? sh : j === 1 ? up : 0)), [l[0] + sh, l[1] + up, l[2]], 0.5); }
        const split = seg(t, 1.02, 1.6), lever = seg(t, 2.02, 2.3), enter = seg(t, 3.02, 3.32), rewind = seg(t, 5.84, 6.2), again = seg(t, 7.3, 7.62);
        let u, path; if (t < 5.8) { path = WIN; u = t < 4.4 ? mix(0, FORK, clamp((t - 3.32) / 0.98)) : mix(FORK, 1, seg(t, 4.4, 4.76)); } else if (t < 6.24) { path = WIN; u = mix(1, FORK, rewind); } else if (t < 7.45) { path = LOSS; u = mix(FORK, 1, clamp((t - 6.24) / 0.5)); } else { path = WIN; u = 0.2 * clamp((t - 7.9) / 0.4); }
        const val = valueAt(path, u), hx = cx(u), hy = cy(val), chart = Math.max(enter * (1 - seg(t, 4.8, 5.05)), rewind) * (t < 7.45 ? 1 - seg(t, 7.05, 7.3) : again);
        // The stage for the price: floor and ceiling arrive together
        slab.visible = lid.visible = chart > 0.01; slab.position.set((X0 + X1) / 2 + 0.2, mix(BASE - 0.5, LOW - 0.41, chart), 0); lid.position.set((X0 + X1) / 2 + 0.2, mix(HIGH + 3.5, HIGH, chart), 0); lid.scale.set(1, 1, 1); pane.material.opacity = 0.4 * chart;
        win.visible = chart > 0.5 && (path === WIN) && t > 3.3; loss.visible = chart > 0.5 && path === LOSS; ghost.visible = chart > 0.5 && path === LOSS; upto(win, u); upto(loss, u); upto(ghost, 1);
        // Coin trades pass overhead, and each one drops a fee
        for (let i = 0; i < 12; i++) { const x = (i * 1.1 + t * 4.6) % 13.2 - 4.4, e = clamp(Math.min(x + 4.4, 8.8 - x) / 1.4) * (1 - seg(t, 0.9, 1.15)); tokens.put(i, x, 2.1 + Math.sin(i * 2.1 + t * 5) * 0.12, 0, e * 0.78, e * 0.78, e * 0.78, Math.PI / 2 - 0.25, 0, x * 1.1); }
        // The money: a hundred cubes that keep their identity from start to end
        let inWallet = 0; const wx = mix(2.2, -2.3, split);
        for (let i = 0; i < N; i++) {
          const iz = Math.floor(i / 25), iy = Math.floor(i % 25 / 5), ix = i % 5, own = i >= N - STAKE_N, order = iy * 20 + (ix * 7 + iz * 5) % 20, d = clamp((t - order / N * 0.68) / 0.22);
          const hxw = wx + (ix - 2) * P, hyw = BASE + S / 2 + 0.01 + iy * P, hzw = (iz - 1.5) * P; let x = mix(2.2 + (hash(i + 40) - 0.5) * 6, hxw, ease(d)), y = mix(2.1, hyw, d * d), z = hzw, k = d > 0 ? S : 0, r = (1 - d) * 3 * (hash(i) - 0.5), here = d >= 1;
          if (!own) { const n = iy * 5 + ix + iz * 25, o = n >= N - STAKE_N - NEXT_N ? stagger(t, 7.6, 7.88, i) : 0; if (o) { x = mix(x, cx(0), o); y = mix(y, cy(0) + 0.4, o) + Math.sin(Math.PI * o) * 1.3; z *= 1 - o; k *= 1 - o * o; here = o < 0.5; } }
          else {
            const j = iz - (4 - STAKE_N / 25), sx = 3.4 + (j - 0.5) * P, sz = (ix - 2) * P, q = 0.62; x = mix(x, sx, split); z = mix(z, sz, split);
            x = mix(x, 6.6 + (j - 0.5) * P * q * 0.88, lever); y = mix(y, -1.1 + (iy - 2) * P * q, lever); z = mix(z, sz * q, lever); k = mix(k, S * q * 1.16, lever);
            x = mix(x, cx(0), enter); y = mix(y, cy(0) + 0.4, enter); z *= 1 - enter; k *= 1 - enter; here = here && split < 0.5;
            if (t >= 4.8 && t < 6.24) { const h = stagger(t, 4.8, 5.15, i), b = stagger(t, 5.84, 6.1, i), hw = -2.3 + (ix - 2) * P; x = mix(mix(cx(1), hw, h), cx(FORK), b); y = mix(mix(HIGH, hyw, h), cy(valueAt(WIN, FORK)), b) + Math.sin(Math.PI * h) * 1.4 * (1 - b); z = hzw * h * (1 - b); k = S * Math.min(1, h * 3) * (1 - b); r = (1 - h) * 4 * (hash(i) - 0.5); here = h > 0.5 && b < 0.5; }
            else if (t >= 6.24) { k = 0; here = false; }
          }
          if (here) inWallet++; cubes.put(i, x, y, z, k, k, k, r, r * 0.7, 0);
        }
        // Borrowed money: glass slabs sliding out of the stake
        for (let i = 0; i < lev - 1; i++) { const g = seg(t, 2.28 + i * 0.03, 2.5 + i * 0.03) * (enter < 1 ? 1 : 0), x = mix(6.6 - (i + 1) * 0.7 * g, cx(0), enter); lent.put(i, x, mix(-1.1, cy(0) + 0.4, enter), 0, g * (1 - enter)); }
        // The position rides the price. At the ceiling it breaks up, at the floor it goes under.
        const on = t < 4.8 ? seg(t, 3.2, 3.34) : t < 5.8 ? 1 - seg(t, 4.76, 4.86) : t < 7.2 ? seg(t, 6.02, 6.2) : seg(t, 7.78, 7.92), sink = seg(t, 6.7, 7) * (t < 7.3 ? 1 : 0);
        ride.visible = on > 0.01 && sink < 0.99; ride.scale.setScalar(Math.max(0.001, on * 0.72)); ride.position.set(hx, hy + 0.42 - sink * 1.5, 0); ride.rotation.z = sink * 0.35 + clamp((val - valueAt(path, Math.max(0, u - 0.04))) * 0.05, -0.2, 0.2);
        rings.forEach((m, i) => { const a = clamp((t - 6.78 - i * 0.07) / 0.34); m.visible = a > 0 && a < 1 && t < 7.3; m.scale.setScalar(0.3 + a * 1.9); m.material.opacity = (1 - a) * 0.8; });
        // Profit: cubes become coins, coins are burned one by one
        for (let i = 0; i < PROFIT_N; i++) {
          const show = t > 4.8 && t < 5.95, g = show ? stagger(t, 4.82, 5.12, i) : 0, round = seg(t, 5.14, 5.32), cols = 6, x = mix(cx(1), 1.6 + (i % cols) * 0.86, g), y = mix(HIGH, 1.7 - Math.floor(i / cols) * 0.86, g), b = ease(clamp((t - 5.46 - i / PROFIT_N * 0.18) / 0.12)), k = Math.min(1, g * 3) * (1 - b), turn = i * 0.4 + t * 9;
          profit.put(i, x, y, 0, S * k * (1 - round), undefined, undefined, turn * 0.2, turn * 0.3, 0); coinsM.put(i, x, y + b * 0.5, 0, 0.66 * k * round, 0.66 * k * round, 0.66 * k * round, Math.PI / 2, 0, Math.sin(turn) * 0.7);
        }
        // Words
        const L = v.label, w600 = { w: 600 }; if (t > 0.05) L(`Wallet ${money(inWallet * UNIT)}`, wx, BASE, 1.3, { w: 600, dy: 26, a: clamp(t * 6) });
        L(`Stake ${money(STAKE)}`, mix(3.4, 6.6, lever), mix(BASE, -2.1, lever), mix(1.3, 0.6, lever), { w: 600, dy: 26, a: seg(t, 1.3, 1.6) * (1 - seg(t, 3, 3.12)) });
        L(`${lev - 1} parts borrowed`, 2.8, -2.1, 0.6, { dy: 26, dim: true, a: seg(t, 2.5, 2.75) * (1 - seg(t, 3, 3.12)) });
        L(`Take profit +${TP}%`, X1 + 0.5, HIGH, 1.2, { w: 600, align: "right", dy: -16, a: chart > 0.6 ? chart : 0 }); L(`Liquidation −${Math.round(LIQ)}%`, X1 + 0.5, LOW, 2.2, { w: 600, align: "right", color: "#fff", plain: true, dy: -14, a: chart > 0.95 ? 1 : 0 });
        const now = pnl(val); if (t < 7.1) L((now > 0 ? "+" : "") + money(now), hx, hy + 0.95, 0, { w: 600, size: 18, dy: -14, a: on * seg(t, 3.32, 3.4) * (1 - sink) });
        const y0 = 1.7 - Math.ceil(PROFIT_N / 6) * 0.86, fade = 1 - seg(t, 5.76, 5.86), o = a => ({ w: 600, size: 16, a }); L(`Profit ${money(PROFIT)}`, 3.75, y0, 0, o(seg(t, 5, 5.1) * (1 - seg(t, 5.16, 5.22)))); L("Buys the coin", 3.75, y0, 0, o(seg(t, 5.22, 5.3) * (1 - seg(t, 5.46, 5.52)))); L("Burned for good", 3.75, y0, 0, o(seg(t, 5.56, 5.64) * fade));
        if (t > 7.4) L(`Next stake ${money(NEXT_N * UNIT)}`, hx, hy + 1, 0, { ...w600, dy: -14, a: seg(t, 7.85, 7.98) });
        return v.dirty;
      };
    } });
    v.manual = true; return v;
  };

  // ---------- 3. the order book, live ----------
  Terrain($("#land"), { theme: "light" });

  // ---------- 4. a year: one column a day, as tall as SOL's price, coloured by how that day's trade ended ----------
  const D = window.HISTORY; if (!D) return;
  const n = D.days.length, hi = Math.max(...D.price), lo = Math.min(...D.price.filter(Boolean)), iHi = D.price.indexOf(hi), iLo = D.price.indexOf(lo), date = i => new Date((D.from + i * 86400) * 1000), span = h => h <= 1 ? "within an hour" : h < 48 ? `in ${h} hours` : `in ${Math.round(h / 24)} days`;
  Stage.view($("#field"), { theme: "light", fov: 26, base: 2.2, build(v) {
    const { scene, th } = v, C = 0.31, cols = Math.ceil(n / 7), geo = new T.BoxGeometry(C * 0.84, 1, C * 0.84); geo.translate(0, 0.5, 0); Stage.ground(v, 0);
    const m = Stage.many(geo, mat(0xffffff, { roughness: 0.4 }), n), col = { 1: new T.Color(0xf4f5f6), 0: new T.Color(0x1c1d20) }, open = new T.Color(0x9a9ea4), X = i => (Math.floor(i / 7) - cols / 2 + 0.5) * C, Z = i => (i % 7 - 3) * C, H = i => (D.price[i] || lo) / hi * 3.1; D.days.forEach((d, i) => m.setColorAt(i, col[d[1]] || open)); scene.add(m);
    let P = Stage.still ? 1 : 0, was = -1, hot = -1; const c = v.canvas;
    c.addEventListener("pointermove", e => { m.computeBoundingSphere(); const h = v.ray(e.clientX, e.clientY).intersectObject(m)[0]; hot = h ? h.instanceId : -1; v.poke(); }); c.addEventListener("pointerleave", () => { hot = -1; v.poke(); });
    return (dt, t) => {
      const b = c.getBoundingClientRect(), goal = Stage.still ? 1 : clamp((innerHeight * 0.95 - b.top) / (innerHeight * 0.85)); P = damp(P, goal, 6, dt); const a = ease(P), turn = Stage.still ? 0 : Math.sin(t / 8) * 0.8;
      v.shoot([mix(-9, 2.6, a) + turn, mix(3.4, 8, a), 16], [0, 0.95, 0]);
      if (Math.abs(P - was) > 0.0004) { was = P; for (let i = 0; i < n; i++) { const k = ease(clamp(P * 1.35 * (n + 60) / 60 - i / 60 - 0.2, 0, 1)); m.put(i, X(i), 0, Z(i), k > 0 ? 1 : 0, H(i) * k, k > 0 ? 1 : 0); } }
      const small = v.w < 700; for (const [i, w] of [[iHi, "High"], [iLo, "Low"]]) if (hot < 0) v.label(`${w} $${D.price[i].toFixed(0)}`, X(i), H(i), Z(i), { w: 600, dy: -16, a: clamp(P * 6 - 5) });
      let k = 0; for (let i = 0; i < n - 14; i++) if (date(i).getUTCDate() === 1 && (!small || k++ % 3 === 0)) v.label(date(i).toLocaleDateString("en-US", { month: "short", timeZone: "UTC" }), X(i), 0, 3.6 * C, { dim: true, size: 13, dy: 14, a: clamp(P * 4 - 2) });
      if (hot >= 0) { const d = D.days[hot]; v.label(`${date(hot).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}: opened at $${d[3].toFixed(2)}, ${d[1] === 1 ? "won " + span(d[2]) : d[1] === 0 ? "liquidated " + span(d[2]) : "still open"}`, X(hot), H(hot), Z(hot), { w: 600, size: 15, dy: -20 }); }
      return true;
    };
  } });
})();
