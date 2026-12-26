// "A year of real days": the rules tested on every day of the past year.
// Data comes from data/history.js, built by tools/build-history.mjs.
(() => {
  const D = window.HISTORY, still = document.documentElement.classList.contains("still");
  if (!D) { $("#year").hidden = true; return; }
  const c = $("#days"), N = D.days.length, COLS = Math.ceil(N / 7), clamp = v => Math.max(0, Math.min(1, v)), ease = v => 1 - (1 - v) ** 3;
  const date = i => new Date((D.from + i * 86400) * 1000), lo = Math.min(...D.price.filter(Boolean)), hi = Math.max(...D.price);
  const span = h => h <= 1 ? "within an hour" : h < 48 ? `in ${h} hours` : `in ${Math.round(h / 24)} days`;
  const p100 = v => (v < 0 ? "−" : "") + "$" + Math.abs(v).toFixed(2);
  const months = D.days.map((_, i) => date(i).getUTCDate() === 1 && i < N - 14 ? date(i).toLocaleDateString("en-US", { month: "short", timeZone: "UTC" }) : "");
  const iHi = D.price.indexOf(hi), iLo = D.price.indexOf(lo), wonEl = $("#ywon"), lostEl = $("#ylost");
  let W = 0, H = 0, cell = 0, PH = 0, P = still ? 1 : 0, hot = -1;

  function draw() {
    const d = Math.min(2, devicePixelRatio || 1); W = c.clientWidth; if (!W) return; cell = W / COLS; PH = W < 640 ? 130 : 190; H = PH + 26 + cell * 7 + 24;
    if (c._h !== H) { c._h = H; c.style.height = H + "px"; } if (c.width !== Math.round(W * d) || c.height !== Math.round(H * d)) { c.width = Math.round(W * d); c.height = Math.round(H * d); }
    const g = c.getContext("2d"); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, W, H); g.fillStyle = g.strokeStyle = "#000";
    const n = P * (N + 16), X = i => (i + .5) / 7 * cell, Y = v => 22 + (hi - v) / (hi - lo) * (PH - 34), sq = cell - Math.max(1.5, cell * .16);
    // The real price
    const last = Math.min(N - 1, n); g.beginPath(); for (let i = 0; i <= last; i++) if (D.price[i]) g.lineTo(X(i), Y(D.price[i])); g.lineWidth = W < 640 ? 1.5 : 2; g.lineJoin = "round"; g.stroke();
    g.font = '500 13px "Instrument Sans",system-ui,sans-serif';
    for (const [i, up] of [[iHi, 1], [iLo, 0]]) if (last >= i) { g.textAlign = X(i) < 60 ? "left" : X(i) > W - 60 ? "right" : "center"; g.fillText("$" + D.price[i].toFixed(0), X(i), Y(D.price[i]) + (up ? -8 : 18)); }
    // One square a day, dropping from the price it was opened at
    let won = 0, lost = 0;
    for (let i = 0; i < N && i <= n; i++) {
      const [day, r] = D.days[i], k = ease(clamp((n - i) / 16)), x = Math.floor(day / 7) * cell, y0 = Y(D.price[i] ?? lo), y = y0 + (PH + 26 + (day % 7) * cell - y0) * k, q = sq * (.4 + .6 * k);
      const px = X(day) - q / 2 + (x + sq / 2 - X(day)) * k, py = y;
      if (k > .5) r === 1 ? won++ : r === 0 && lost++;
      if (r === 0) g.fillRect(px, py, q, q); else if (r === 1) { const l = cell < 10 ? 1 : 1.5; g.lineWidth = l; g.strokeRect(px + l / 2, py + l / 2, q - l, q - l); } else { g.beginPath(); g.arc(px + q / 2, py + q / 2, q / 5, 0, 7); g.fill(); }
      if (i === hot) { g.lineWidth = 2; g.strokeRect(px - 3, py - 3, q + 6, q + 6); }
    }
    // Months
    g.fillStyle = "#616161"; g.textAlign = "left"; g.font = '400 13px "Instrument Sans",system-ui,sans-serif';
    for (let i = 0, m = 0; i < N; i++) if (months[i]) { if (W > 640 || m % 3 === 0) g.fillText(months[i], Math.floor(i / 7) * cell, H - 5); m++; }
    put(wonEl, String(won)); put(lostEl, String(lost));
  }

  let raf = 0, seen = false;
  let drawn = -1;
  const goal = () => clamp((innerHeight * .82 - c.getBoundingClientRect().top) / (innerHeight * .72));
  function step() { raf = 0; const t = goal(); P += (t - P) * .12; if (Math.abs(t - P) < .001) P = t; if (P !== drawn) { drawn = P; draw(); } if (P !== t) wake(); }
  function wake() { if (!raf && !still) raf = requestAnimationFrame(step); }
  // Measuring the page on every scroll is slow, so only do it while the chart is near the screen.
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; wake(); }, { rootMargin: "20%" }).observe(c);
  addEventListener("scroll", () => { if (seen) wake(); }, { passive: true });
  c._redraw = () => draw();
  hover(c, (x, y) => {
    const row = Math.floor((y - PH - 26) / cell), i = row >= 0 && row < 7 ? Math.floor(x / cell) * 7 + row : y < PH ? Math.round(x / cell * 7 - .5) : -1, d = D.days[i]; hot = d ? i : -1;
    return d ? `${date(d[0]).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })}: opened at $${d[3].toFixed(2)}, ${d[1] === 1 ? "won " + span(d[2]) : d[1] === 0 ? "liquidated " + span(d[2]) : "still open"}` : "";
  });
  c.addEventListener("pointerleave", () => { hot = -1; draw(); });
  new ResizeObserver(draw).observe(c.parentElement); document.fonts.ready.then(draw);

  // ---------- the findings ----------
  const mine = D.levels.find(l => l.lev === D.rules.lev), even = 100 / (100 + pnlAt(100, 100, 100 * (1 + D.rules.tp))) * 100;
  put(wonEl, String(D.won)); put(lostEl, String(D.lost)); $("#field")?.setAttribute("aria-label", `One test trade a day for a year: ${D.won} won, ${D.lost} were liquidated, ${D.open} still open.`);
  put($("#yavg"), p100(mine.avg)); put($("#yhalf"), `${Math.round(D.hours50 / 24 * 10) / 10} days`); put($("#ylong"), `${Math.round(D.longest / 24)} days`);
  c.setAttribute("aria-label", `One test trade a day for a year: ${D.won} won, ${D.lost} were liquidated, ${D.open} still open.`);
  const rate = y => y.won / y.n * 100, beat = D.years.filter(y => rate(y) > even).length;
  put($("#yt"), `It cleared break-even in ${beat} of ${D.years.length} years`);
  put($("#ys"), `A win pays about half of what a loss costs, so it needs to win ${even.toFixed(0)}% of the time, marked by the upright line, before funding.`);
  html($("#yrows"), D.years.map((y, i) => `<li style="--i:${i}"><b>${y.y}</b><span class="bar"><i style="--w:${rate(y)}%"></i><u style="left:${even}%"></u></span><span>${rate(y).toFixed(0)}% won</span></li>`).join(""));
  const worst = Math.max(...D.levels.map(l => Math.abs(l.avg)));
  html($("#lvrows"), D.levels.map((l, i) => `<li style="--i:${i}"${l === mine ? ' class="me"' : ""}><b>${l.lev}x</b><span class="bar"><i style="--w:${Math.abs(l.avg) / worst * 100}%"></i></span><span>${p100(l.avg)}</span></li>`).join(""));
  put($("#ysrc"), `Tested on real Coinbase hourly prices and Hyperliquid funding, up to ${new Date(D.built * 1000).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" })}. One test trade opens every day at midnight UTC, so trades overlap. By-year results use ${D.hours.toLocaleString("en-US")} hourly prices since July 2021. Past results don't predict future ones.`);
  const grow = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add("seen"); grow.unobserve(e.target); } }), { threshold: .3 });
  document.querySelectorAll(".rows").forEach(r => grow.observe(r));
})();
