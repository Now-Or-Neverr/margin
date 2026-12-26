// Fill these in at launch. Empty values stay hidden on the page.
const CONFIG = { coin: "", x: "" };

const { RULES, SUPPLY, START, HOUR, pnlAt, levels } = Sim;

const $ = s => document.querySelector(s);
const put = (el, v) => { if (el && el.textContent !== v) el.textContent = v; };
const html = (el, v) => { if (el && el._h !== v) { el._h = v; el.innerHTML = v; } };
const whole = v => Math.round(Math.abs(v)).toLocaleString("en-US");
const usd = v => "$" + whole(v);
const signed = v => (Math.round(v) < 0 ? "−" : Math.round(v) > 0 ? "+" : "") + usd(v);
const sol = v => "$" + v.toFixed(2);
const pct = (v, d = 1) => (Math.abs(v) * 100).toFixed(d) + "%";
const coins = v => v >= 1e6 ? (v / 1e6).toFixed(2) + "M" : Math.round(v / 1e3) + "K";
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const LIQ = 1 - levels(1).liq;

let s = null, showAll = false, fine = { n: 0, line: [] };

const time = t => new Date(t * 1000).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const day = t => new Date(t * 1000).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
function lasted(t) {
  const h = (t.closedAt - t.openedAt) / HOUR;
  return h <= 1 ? "under an hour" : h < 48 ? plural(Math.round(h), "hour") : plural(Math.round(h / 24), "day");
}

// The open trade gets the finest candles that cover it in one request.
async function loadLine() {
  const p = s?.pos;
  if (!p || !($("#chart") || $("#hero"))) return;
  const age = Date.now() / 1000 - p.openedAt, step = [60, 300, 900].find(x => age / x < 290);
  if (!step) { fine = { n: 0, line: [] }; return; }
  try {
    const got = await Feed.candles(p.openedAt, step);
    fine = { n: p.n, line: got.map(c => [Math.min(c.t + step, Date.now() / 1000), c.close]) };
    render();
  } catch { /* the hourly line stays until the next try */ }
}
function priceLine(p) {
  const l = fine.n === p.n && fine.line.length ? fine.line
    : feed.list.filter(c => c.t >= p.openedAt).slice(0, -1).map(c => [c.t + HOUR, c.close]);
  return [[p.openedAt, p.entry], ...l];
}

// ---------- flat version of the hero, only for browsers without 3D ----------
function draw() {
  if (!document.documentElement.classList.contains("no3d")) return;
  const el = $("#chart"), W = el?.clientWidth, H = el?.clientHeight, p = s?.pos;
  if (!p || !W) return;
  const pad = Math.max(18, (W - 1080) / 2), top = 44, floor = H - 64;
  const y = v => floor - (v - p.liq) / (p.tp - p.liq) * (floor - top);
  const right = W - pad - (W < 640 ? 64 : 150);
  const now = Date.now() / 1000, L = priceLine(p), span = Math.max(now - p.openedAt, 6 * HOUR);
  const x = t => pad + (t - p.openedAt) / span * (right - pad);
  const cx = x(now), cy = y(s.price);
  const path = "M" + [...L.map(([t, v]) => `${x(t).toFixed(1)} ${y(v).toFixed(1)}`), `${cx.toFixed(1)} ${cy.toFixed(1)}`].join("L");
  const room = floor - cy, mid = cy + room / 2 + 5, ey = y(p.entry);
  html(el, `
    <path d="M0 ${top}H${W}" stroke="#000" stroke-width="2"/>
    <text x="${pad}" y="${top - 15}">Take profit ${sol(p.tp)}</text>
    <path d="M0 ${ey}H${W}" stroke="#bbb" stroke-dasharray="2 5"/>
    <text x="${W - pad}" y="${W < 640 ? top - 15 : ey - 8}" text-anchor="end" fill="#616161">Entry ${sol(p.entry)}</text>
    <rect y="${floor}" width="${W}" height="${H - floor}"/>
    <text x="${pad}" y="${floor + 38}" fill="#fff">Liquidation ${sol(p.liq)}</text>
    <path d="${path}" fill="none" stroke="#000" stroke-width="2" stroke-linejoin="round"/>
    <path d="M${cx} ${cy}V${floor}" stroke="#000"/>
    <circle cx="${cx}" cy="${cy}" r="6" fill="#fff" stroke="#000" stroke-width="2.5"/>
    ${room > 40 ? `<text x="${cx + 10}" y="${mid}" stroke="#fff" stroke-width="5" paint-order="stroke">${pct(1 - p.liq / s.price)} left</text>` : ""}`);
}

function hero() {
  const p = s.pos;
  if (!p || !$("#w1")) return;
  put($("#plabel"), `Trade ${p.n}, open ${s.pnl < 0 ? "loss" : "profit"}`);
  put($("#pnl"), signed(s.pnl));
  put($("#pstake"), `on a ${usd(p.stake)} stake, SOL at ${sol(s.price)}`);
  const win = pnlAt(p.stake, p.entry, p.tp);
  put($("#w1"), `Burns ${usd(win)}`);
  put($("#w2"), `SOL has to rise ${pct(p.tp / s.price - 1)} to ${sol(p.tp)}. The profit buys the coin and burns it.`);
  put($("#l1"), `Loses ${usd(p.stake)}`);
  put($("#l2"), `SOL has to fall ${pct(1 - p.liq / s.price)} to ${sol(p.liq)}. The next trade opens on the hour, with half of the ${usd(s.wallet)} still in the wallet.`);
}

function whatIf() {
  if (!$("#mv")) return;
  const p = s?.pos, m = +$("#mv").value / 100;
  if (!p) return;
  const text = (m < 0 ? "−" : m > 0 ? "+" : "") + pct(m);
  put($("#mvo"), text);
  $("#mv").setAttribute("aria-valuetext", text);
  const win = pnlAt(p.stake, p.entry, p.tp);
  if (m >= RULES.takeProfit) html($("#wr"), `<b>Won, ${usd(win)} burned</b>It closes at +${pct(RULES.takeProfit, 0)}, so going higher adds nothing to this trade.`);
  else if (m <= -LIQ) html($("#wr"), `<b>Liquidated, ${usd(p.stake)} lost</b>It ends at −${pct(LIQ, 0)}, even if SOL bounces right after.`);
  else { const v = pnlAt(p.stake, p.entry, p.entry * (1 + m)); html($("#wr"), `<b>Still open, ${signed(v)}</b>That is ${v < 0 ? "−" : "+"}${pct(v / p.stake, 0)} on the ${usd(p.stake)} stake, after trading fees.`); }
}

function trades() {
  if (!$("#tb")) return;
  const c = s.closed, wins = c.filter(t => t.kind === "win").length;
  if (!c.length) return put($("#ts"), "No trade has closed yet.");
  put($("#ts"), `Since ${day(START)}: ${wins} won, ${c.length - wins} liquidated. ${usd(s.burnedUsd)} of profit burned ${pct(1 - s.supply / SUPPLY)} of all coins, and ${usd(s.lostUsd)} was lost. Coin counts assume a ${usd(Sim.COIN_CAP)} market cap.`);
  const rec = c.slice(0, 40).reverse();
  html($("#rec"), rec.map((t, i) => `<i class="${t.kind}" style="--i:${i}"></i>`).join(""));
  $("#rec").setAttribute("aria-label", "Results, oldest first: " + rec.map(t => t.kind === "win" ? "won" : "lost").join(", "));
  html($("#tb"), `<div class="tr hd"><span>#</span><span></span><span>What happened</span><span class="n">Stake</span><span class="n">Result</span><span class="n">Coins burned</span></div>` +
    c.slice(0, showAll ? c.length : 8).map(t => `<div class="tr"><span class="i">${t.n}</span><b>${t.kind === "win" ? "Won" : "Liquidated"}</b><span class="w">SOL ${sol(t.entry)} to ${sol(t.exit)} in ${lasted(t)}</span><span class="n s">${usd(t.stake)}</span><span class="n p">${signed(t.pnl)}</span><span class="n c">${t.coins ? coins(t.coins) : "none"}<i> burned</i></span></div>`).join(""));
  $("#more").hidden = showAll || c.length <= 8;
}

// Between trades the result covers the chart until the next one opens.
function between() {
  const box = $("#end"), t = s.closed[0], won = t?.kind === "win";
  if (!box) return;
  box.classList.toggle("on", !s.pos);
  if (s.pos || !t) return;
  box.className = `on ${t.kind}`;
  const next = `The next trade opens at ${time((Math.floor(Date.now() / 1000 / HOUR) + 1) * HOUR)}.`;
  put(box.querySelector("b"), won ? "Took profit." : "Liquidated.");
  put(box.querySelector("span"), (won ? `${usd(t.pnl)} bought and burned ${coins(t.coins)} coins. ` : `${usd(t.stake)} is gone. `) + next);
  put($("#plabel"), `Trade ${t.n}, closed`);
  put($("#pnl"), signed(t.pnl));
  put($("#pstake"), `SOL ${sol(t.entry)} to ${sol(t.exit)}`);
}

function render(status) {
  if (status === "down") return put($("#clock"), "Can't reach Coinbase for the SOL price. Trying again.");
  if (!feed.list.length) return;
  const had = s?.pos?.n;
  s = Sim.replay(feed.list, Date.now() / 1000);
  document.body.classList.remove("loading");
  document.body.classList.toggle("flat", !s.pos);
  const age = (Date.now() - feed.at) / 1000;
  put($("#clock"), age < 90 ? `SOL is ${sol(s.price)}, live from Coinbase.` : `SOL price is ${plural(Math.round(age / 60), "minute")} old. Reconnecting.`);
  between(); draw(); hero(); whatIf(); trades();
  window.onState?.(s);
  if (s.pos && s.pos.n !== had) loadLine();
}

// ---------- setup ----------
const words = { lev: RULES.leverage, tp: RULES.takeProfit * 100, liq: Math.round(LIQ * 100), share: RULES.stakeShare === 0.5 ? "half" : pct(RULES.stakeShare, 0) };
for (const e of document.querySelectorAll("[data-r]")) e.textContent = words[e.dataset.r];
if ($("#mv")) {
  // Slider track: black where it is liquidated, white where it is open, grey where it has won.
  const at = v => ((v + 12) / 20 * 100).toFixed(1) + "%", a = at(-LIQ * 100), b = at(RULES.takeProfit * 100);
  $("#mv").style.setProperty("--track", `linear-gradient(90deg,#000 ${a},#f0f1f2 ${a} ${b},#8a8e94 ${b})`);
}
if (CONFIG.x && $("#xl")) { $("#xl").href = CONFIG.x; $("#xl").hidden = false; }
if (CONFIG.coin && $("#ca")) {
  const b = $("#ca"), label = `Copy ${CONFIG.coin.slice(0, 4)}…${CONFIG.coin.slice(-4)}`;
  b.hidden = false; b.textContent = label; put($("#ft"), CONFIG.coin);
  b.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(CONFIG.coin); b.textContent = "Copied"; } catch { b.textContent = "Couldn't copy"; }
    setTimeout(() => { b.textContent = label; }, 1400);
  });
}
$("#mv")?.addEventListener("input", whatIf);
$("#more")?.addEventListener("click", () => { showAll = true; trades(); });
addEventListener("resize", draw);
new IntersectionObserver(([e]) => $("#flow").classList.toggle("off", !e.isIntersecting)).observe($("#flow"));
if ($("#rec")) new IntersectionObserver(([e], o) => { if (e.isIntersecting) { e.target.classList.add("seen"); o.disconnect(); } }, { threshold: 0.6 }).observe($("#rec"));
const feed = Feed.create(START, render);
feed.start();
setInterval(() => { if (!document.hidden) render(); }, 1000);
setInterval(() => { if (!document.hidden) loadLine(); }, 60000);
if (document.documentElement.classList.contains("still")) {
  $("#motion").hidden = false;
  $("#motion button").addEventListener("click", () => { try { localStorage.motion = "on"; } catch { /* lasts until the next visit */ } document.documentElement.classList.remove("still"); location.reload(); });
}
