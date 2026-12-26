// "How one trade works": a scene driven by scroll position. home.js draws it in 3D; paint() is the flat version for browsers without 3D.
// paint() is a pure function of T (story time), so it runs backwards as well as
// forwards. The money is 100 squares that keep their identity from start to end.
(() => {
  const { RULES, pnlAt, levels } = Sim;

  // ---------- the example, worked out from the real rules ----------
  const WALLET = 1000, N = 100, UNIT = WALLET / N, ENTRY = 60;
  const STAKE_N = Math.round(N * RULES.stakeShare), STAKE = STAKE_N * UNIT;
  const TP = RULES.takeProfit * 100, LIQ = (1 - levels(1).liq) * 100;
  const pnl = pct => pnlAt(STAKE, ENTRY, ENTRY * (1 + pct / 100));
  const PROFIT = pnl(TP), PROFIT_N = Math.round(PROFIT / UNIT);
  const NEXT_N = Math.round((N - STAKE_N) * RULES.stakeShare);

  // ---------- timing ----------
  const STARTS = [0, 1, 2, 3, 4.4, 5.8, 7.3], END = 8.3;
  const HOLDS = [0.96, 1.8, 2.8, 4.2, 5.42, 7.22, 8.3];
  const SCREENS_PER_UNIT = 0.72, LEAD = 0.45;

  const clamp = v => v < 0 ? 0 : v > 1 ? 1 : v;
  const ease = v => v * v * v * (v * (v * 6 - 15) + 10);
  const mix = (a, b, k) => a + (b - a) * k;
  const seg = (t, a, b) => ease(clamp((t - a) / (b - a)));
  const hash = i => { const v = Math.sin(i * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); };
  const stagger = (t, a, b, i) => ease(clamp((t - a) / (b - a) * 1.45 - 0.45 * hash(i)));
  const money = v => (Math.round(v) < 0 ? "−" : "") + "$" + Math.abs(Math.round(v)).toLocaleString("en-US");

  // ---------- two endings that share a beginning ----------
  const FORK = 0.62;
  const start = [[0, 0], [0.12, 1.4], [0.25, -1.2], [0.4, -5.8], [0.5, -4.2], [FORK, -1]];
  const curve = pts => {
    const out = [], n = 150;
    for (let i = 0; i <= n; i++) {
      const u = i / n, j = Math.max(1, pts.findIndex(p => p[0] >= u)), [a, va] = pts[j - 1], [b, vb] = pts[j];
      const near = Math.min(u, 1 - u, 0.05) / 0.05;   // no noise where the line must hit a level
      out.push([u, mix(va, vb, (u - a) / (b - a)) + (hash(i) - 0.5) * 0.8 * near]);
    }
    return out;
  };
  const WIN = curve([...start, [0.74, 2.4], [0.85, 1.5], [1, TP]]);
  const LOSS = curve([...start, [0.72, 0.6], [0.81, -3.6], [0.89, -2.7], [1, -LIQ]]);
  const valueAt = (c, u) => {
    const f = clamp(u) * (c.length - 1), i = Math.min(c.length - 2, Math.floor(f));
    return mix(c[i][1], c[i + 1][1], f - i);
  };

  // ---------- the scene, in a box 100 wide and 80 high ----------
  const GRID_Y = 25, PITCH = 3, SIZE = 2.4, CHART = [28, 86], TOP = 12, FLOOR = 66;
  const LEV_ROWS = 2, LEV_COLS = Math.ceil(RULES.leverage / LEV_ROWS), LEV_W = (58 - (LEV_COLS - 1) * 2) / LEV_COLS;
  const cy = pct => TOP + (TP - pct) / (TP + LIQ) * (FLOOR - TOP);
  const cx = u => mix(CHART[0], CHART[1], u);
  const isStake = i => i % 10 >= 10 - STAKE_N / 10;

  function paint(ctx, W, H, T, box) {
    const k = Math.min(box.w / 100, box.h / 80);
    const ox = box.x + (box.w - 100 * k) / 2, oy = box.y + (box.h - 80 * k) / 2;
    const X = v => ox + v * k, Y = v => oy + v * k, font = Math.max(13, Math.min(16, 2.3 * k));
    const alpha = a => { ctx.globalAlpha = clamp(a); };
    const text = (s, x, y, a = 1, align = "left", weight = 500) => {
      if (a <= 0.01) return;
      alpha(a); ctx.font = `${weight} ${font}px "Instrument Sans",system-ui,sans-serif`;
      ctx.textAlign = align; ctx.fillStyle = "#000"; ctx.fillText(s, x, y); alpha(1);
    };
    const line = (pts, a, width = 2) => {
      if (a <= 0.01 || pts.length < 2) return;
      alpha(a); ctx.beginPath(); pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
      ctx.lineWidth = width; ctx.stroke(); alpha(1);
    };

    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = ctx.strokeStyle = "#000"; ctx.lineJoin = "round";

    // Phases
    const split = seg(T, 1.02, 1.6), lever = seg(T, 2.02, 2.3), enter = seg(T, 3.02, 3.32);
    const home = t => stagger(T, 4.8, 5.15, t), rewind = seg(T, 5.84, 6.2);
    const burst = seg(T, 6.76, 6.8), again = seg(T, 7.3, 7.62), out = t => stagger(T, 7.6, 7.88, t);

    // Where the price is
    let u, path;
    if (T < 5.8) { path = WIN; u = T < 4.4 ? mix(0, FORK, clamp((T - 3.32) / 0.98)) : mix(FORK, 1, seg(T, 4.4, 4.76)); }
    else if (T < 6.24) { path = WIN; u = mix(1, FORK, rewind); }
    else if (T < 7.45) { path = LOSS; u = mix(FORK, 1, clamp((T - 6.24) / 0.5)); }
    else { path = WIN; u = 0.2 * clamp((T - 7.9) / 0.4); }
    const val = valueAt(path, u), dot = [X(cx(u)), Y(cy(val))];
    const chart = Math.max(enter * (1 - seg(T, 4.8, 5.05)), rewind) * (T < 7.45 ? 1 - seg(T, 6.9, 7.1) : again);
    const dotOn = T < 4.8 ? seg(T, 3.2, 3.32) : T < 5.8 ? 1 - seg(T, 4.8, 4.9) : T < 7 ? seg(T, 6.05, 6.2) * (1 - burst) : seg(T, 7.78, 7.9);

    // Coin trades passing overhead, each dropping a fee
    const tape = 1 - seg(T, 0.9, 1.1);
    if (tape > 0) {
      alpha(tape); ctx.lineWidth = 2;
      for (let i = 0; i < 12; i++) {
        const x = (i * 9 + T * 38) % 108 - 4, edge = clamp(Math.min(x + 4, 104 - x) / 8);
        alpha(tape * edge); ctx.beginPath(); ctx.arc(X(x), Y(5), 1.9 * k, 0, 7); ctx.stroke();
      }
      alpha(1);
    }

    // Chart: both levels, the line, and the ending that didn't happen
    if (chart > 0) {
      const reach = Math.max(enter, 0.001);
      line([[X(CHART[0]), Y(TOP)], [X(mix(CHART[0], 100, reach)), Y(TOP)]], chart, 2);
      text(`Take profit +${TP}%`, X(CHART[0]), Y(TOP) - 9, chart);
      ctx.setLineDash([2, 5]); line([[X(CHART[0]), Y(cy(0))], [X(mix(CHART[0], 100, reach)), Y(cy(0))]], chart * 0.45, 1); ctx.setLineDash([]);
      const upTo = (c, end) => [...c.filter(p => p[0] < end).map(p => [X(cx(p[0])), Y(cy(p[1]))]), [X(cx(end)), Y(cy(valueAt(c, end)))]];
      if (T > 5.8 && T < 7.45) line(upTo(WIN, 1), chart * 0.16, 2);
      if (T > 3.3) line(upTo(path, u), chart, 2.5);
    }

    // Borrowed money: outlines sliding out from behind the stake
    if (lever > 0 && enter < 1) for (let i = 1; i < RULES.leverage; i++) {
      const c = i % LEV_COLS, r = Math.floor(i / LEV_COLS), g = seg(T, 2.3 + i * 0.025, 2.5 + i * 0.025);
      if (!g) continue;
      const w = LEV_W, h = LEV_W * 2, x0 = 40, y0 = 38;
      const x = mix(mix(x0, x0 + c * (LEV_W + 2), g), cx(0), enter), y = mix(mix(y0, y0 - r * (h + 2), g), cy(0), enter), s = 1 - enter;
      alpha(1); ctx.lineWidth = 1.5; ctx.strokeRect(X(x), Y(y), w * k * s, h * k * s);
    }

    // The money
    let inWallet = 0;
    const base = Y(FLOOR), hide = H + 2;
    let floor = mix(hide, base, enter);
    floor = mix(floor, hide, seg(T, 4.78, 5)); floor = mix(floor, base, seg(T, 5.84, 6.12));
    floor = mix(floor, -2, seg(T, 6.82, 7.12)); floor = mix(floor, base, again);

    for (let i = 0; i < N; i++) {
      const c = i % 10, r = Math.floor(i / 10), stake = isStake(i), order = (9 - r) * 10 + (i * 7) % 10;
      const drop = clamp((T - order / N * 0.68) / 0.22), fall = drop * drop;
      let x = mix(6 + hash(i + 40) * 88, 35 + c * PITCH, ease(drop)), y = mix(5, GRID_Y + r * PITCH, fall), s = SIZE;
      if (drop <= 0) continue;
      const wx = 2 + c * PITCH, wy = GRID_Y + r * PITCH;
      let here = drop >= 1;
      if (!stake) {
        x = mix(x, wx, split);
        const n = c * 10 + r, goes = n < NEXT_N, o = goes ? out(i) : 0;
        if (o) { x = mix(x, cx(0), o); y = mix(y, cy(0), o) - Math.sin(Math.PI * o) * 5; s *= 1 - o * o; here = o < 0.5; }
      } else {
        const col = c - (10 - STAKE_N / 10), small = LEV_W / (STAKE_N / 10);
        x = mix(x, 60 + col * PITCH, split);
        x = mix(x, 40 + col * small, lever); y = mix(y, 38 + r * LEV_W / 5, lever); s = mix(s, small * 0.8, lever);
        x = mix(x, cx(0), enter); y = mix(y, cy(0), enter); s *= 1 - enter;
        here = here && split < 0.5;
        if (T >= 4.8 && T < 6.24) {
          const h = home(i), b = stagger(T, 5.84, 6.1, i), from = [cx(1), cy(TP)], to = [cx(FORK), cy(valueAt(WIN, FORK))];
          x = mix(mix(from[0], wx, h), to[0], b); y = mix(mix(from[1], wy, h), to[1], b) - Math.sin(Math.PI * h) * 5;
          s = SIZE * Math.min(1, h * 3) * (1 - b); here = h > 0.5 && b < 0.5;
        } else if (T >= 6.76) {
          const g = clamp((T - 6.76) / 0.3), a = hash(i) * 6.28, d = (4 + hash(i + 9) * 16) * (1 - (1 - g) ** 2);
          x = cx(1) + Math.cos(a) * d - 4 * g; y = cy(-LIQ) - Math.abs(Math.sin(a)) * d * 1.3 + 60 * g * g; s = SIZE;
          if (T > 7.2) s = 0;
        }
      }
      if (here) inWallet++;
      const px = X(x), py = Y(y), ps = s * k;
      if (ps < 0.3 || (stake && T >= 6.76 && py + ps > floor)) continue;
      ctx.fillStyle = "#000"; ctx.fillRect(px, py, ps, ps);
    }

    // Profit: squares become coins, coins are burned down to nothing
    if (T > 4.8 && T < 5.95) for (let i = 0; i < PROFIT_N; i++) {
      const g = stagger(T, 4.82, 5.12, i), round = seg(T, 5.14, 5.32), cols = 8;
      const x = mix(cx(1), 58 + (i % cols) * 4.6, g), y = mix(cy(TP), 30 + Math.floor(i / cols) * 4.6, g), s = mix(SIZE, 3.4, round) * Math.min(1, g * 3) * k;
      const b = clamp((T - 5.46 - i / PROFIT_N * 0.16) / 0.1), gone = 1 - seg(T, 5.7, 5.84);
      if (s < 0.3) continue;
      alpha(gone); ctx.fillStyle = "#000"; ctx.lineWidth = 1.5;
      const mid = [X(x) + s / 2, Y(y) + s / 2];
      if (b > 0) { alpha(gone * 0.3); ctx.beginPath(); ctx.arc(...mid, s / 2, 0, 7); ctx.stroke(); alpha(gone); }
      const q = s * (1 - ease(b));
      if (q > 0.3) { ctx.beginPath(); ctx.roundRect(mid[0] - q / 2, mid[1] - q / 2, q, q, q / 2 * round); ctx.fill(); }
      alpha(1);
    }

    // The price itself, with what the stake is worth
    if (dotOn > 0) {
      const room = base - dot[1];
      if (T < 7) line([dot, [dot[0], base]], dotOn * 0.8, 1);
      alpha(dotOn); ctx.beginPath(); ctx.arc(dot[0], dot[1], 7 * dotOn, 0, 7); ctx.fillStyle = "#fff"; ctx.fill(); ctx.lineWidth = 3; ctx.stroke(); alpha(1);
      const v = pnl(val), label = T > 7 ? "" : (v > 0 ? "+" : "") + money(v);
      if (label) text(label, dot[0] + 14, dot[1] + (room < 30 ? -10 : 18), dotOn * seg(T, 3.32, 3.4), "left", 600);
    }

    // Labels
    const under = Y(GRID_Y + 10 * PITCH) + font + 4, wallet = mix(35, 2, split);
    text(`Wallet ${money(inWallet * UNIT)}`, X(wallet), under, clamp(T * 6));
    text(`Stake ${money(STAKE)}`, X(mix(60, 40, lever)), mix(under, Y(38 + LEV_W * 2) + font + 4, lever), seg(T, 1.3, 1.6) * (1 - seg(T, 3, 3.12)));
    text(`${money(STAKE * RULES.leverage)} position`, X(98), Y(38 + LEV_W * 2) + font + 4, seg(T, 2.5, 2.75) * (1 - seg(T, 3, 3.12)), "right");
    const pl = Y(30 + Math.ceil(PROFIT_N / 8) * 4.6) + font + 4, end = 1 - seg(T, 5.72, 5.84);
    text(`Profit ${money(PROFIT)}`, X(58), pl, seg(T, 5, 5.1) * (1 - seg(T, 5.16, 5.22)));
    text("Buys the coin", X(58), pl, seg(T, 5.22, 5.3) * (1 - seg(T, 5.46, 5.52)));
    text("Burned for good", X(58), pl, seg(T, 5.56, 5.64) * end);
    text(`Next stake ${money(NEXT_N * UNIT)}`, dot[0] + 15, dot[1] + 5, T > 7.4 ? seg(T, 7.85, 7.98) : 0);
    if (floor < H) text(`Liquidation −${Math.round(LIQ)}%`, X(CHART[0]), Math.max(floor, base) + font + 14, (1 - seg(T, 6.9, 7) + again) * clamp(1 - (floor - base) / 30));

    // The floor inverts whatever it covers
    if (floor < H) { ctx.globalCompositeOperation = "difference"; ctx.fillStyle = "#fff"; ctx.fillRect(0, floor, W, H - floor); ctx.globalCompositeOperation = "source-over"; }
  }

  // ---------- page ----------
  const root = document.querySelector("#how"), steps = [...root.querySelectorAll(".step")];
  const words = { wallet: money(WALLET), stake: money(STAKE), size: money(STAKE * RULES.leverage), profit: money(PROFIT) };
  for (const e of root.querySelectorAll("[data-x]")) e.textContent = words[e.dataset.x];

  let sharp = 2;  // canvas pixels per screen pixel; lowered if this device can't keep up
  function fit(canvas, w, h) {
    const d = Math.min(sharp, devicePixelRatio || 1), cw = Math.round(w * d), ch = Math.round(h * d);
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    const ctx = canvas.getContext("2d"); ctx.setTransform(d, 0, 0, d, 0, 0); return ctx;
  }

  const make = window.Story3D?.({ RULES, N, STAKE_N, PROFIT_N, NEXT_N, UNIT, STAKE, PROFIT, TP, LIQ, FORK, WIN, LOSS, seg, stagger, hash, valueAt, pnl, money });
  if (make) root.classList.add("solid");

  // Reduced motion: the same scene as one still per step.
  function still() {
    const all = steps.map(s => { const c = document.createElement("canvas"); c.setAttribute("aria-hidden", "true"); s.append(c); return c; });
    const v = make?.(document.createElement("canvas"));
    const shot = (c, i) => { const w = c.clientWidth, h = c.clientHeight, d = Math.min(2, devicePixelRatio || 1); if (!w) return; c.width = w * d; c.height = h * d; v.w = w; v.h = h; v.aspect = v.cam.aspect = w / h; v.T = HOLDS[i]; Stage.paint(v, 10, { canvas: c, g: c.getContext("2d"), w, h, d }); };
    const draw = () => all.forEach((c, i) => { if (v) return shot(c, i); const w = c.clientWidth, h = c.clientHeight; if (w) paint(fit(c, w, h), w, h, HOLDS[i], { x: 16, y: 16, w: w - 32, h: h - 32 }); });
    document.fonts.ready.then(draw); addEventListener("resize", draw);
  }

  function run() {
  root.classList.add("live");
  const track = root.querySelector(".track"), stage = root.querySelector(".scene"), canvas = stage.querySelector("canvas"), nav = [...root.querySelectorAll(".steps button")];
  const v = make?.(canvas); let W = 0, H = 0, box = null, T = -1, raf = 0, last = 0, seen = false, slow = 0;

  function measure() {
    W = stage.clientWidth; H = stage.clientHeight;
    track.style.height = `${H * (1 + (END - LEAD + 0.35) * SCREENS_PER_UNIT)}px`;
    const wide = W > 860, pad = Math.max(wide ? 24 : 18, (W - 1080) / 2);
    box = wide ? { x: pad + 400, y: 70, w: W - 2 * pad - 400, h: H - 170 } : { x: pad, y: 200, w: W - 2 * pad, h: Math.min(H - 300, W * 0.86) };
    T = -1; wake();
  }
  const unit = () => H * SCREENS_PER_UNIT;
  const target = () => Math.max(0, Math.min(END, LEAD - track.getBoundingClientRect().top / unit()));

  function frame(now) {
    raf = 0;
    const goal = target(), dt = Math.min(64, now - last || 16); last = now;
    slow = dt > 24 ? slow + 1 : Math.max(0, slow - 1);
    if (slow > 12 && sharp > 1) { sharp -= 0.5; slow = 0; }
    // Follow the scroll with a little weight, so wheel steps read as one movement.
    T = T < 0 ? goal : T + (goal - T) * (1 - Math.exp(-dt / 110));
    if (Math.abs(goal - T) < 0.0008) T = goal;
    if (v) { v.T = T; v.poke(); } else paint(fit(canvas, W, H), W, H, T, box);
    steps.forEach((s, i) => {
      const a = i ? seg(T, STARTS[i], STARTS[i] + 0.14) : 1, b = i < steps.length - 1 ? seg(T, STARTS[i + 1] - 0.12, STARTS[i + 1]) : 0;
      s.style.opacity = a * (1 - b); s.style.transform = `translateY(${(1 - a) * 22 - b * 22}px)`;
    });
    nav.forEach((n, i) => {
      const p = clamp((T - STARTS[i]) / ((STARTS[i + 1] ?? END) - STARTS[i]));
      n.style.setProperty("--p", p); n.setAttribute("aria-current", T >= STARTS[i] && T < (STARTS[i + 1] ?? END + 1) ? "step" : "false");
    });
    if (T !== goal && seen) raf = requestAnimationFrame(frame);
  }
  function wake() { if (seen && !raf) { last = performance.now(); raf = requestAnimationFrame(frame); } }

  nav.forEach((n, i) => n.addEventListener("click", () => scrollBy({ top: (HOLDS[i] - target()) * unit(), behavior: "smooth" })));
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; wake(); }, { rootMargin: "20%" }).observe(track);
  addEventListener("scroll", wake, { passive: true });
  new ResizeObserver(measure).observe(stage);
  document.fonts.ready.then(() => { T = -1; wake(); });
  }

  if (document.documentElement.classList.contains("still")) still(); else run();
})();
