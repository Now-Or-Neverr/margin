// The 3D engine behind every scene. One WebGL renderer draws all of them, and each finished
// frame is copied to that scene's own canvas, where labels are written as sharp text.
// Quality adapts: slow devices get fewer pixels and frames instead of a stuttering page.
const Stage = (() => {
  const T = window.THREE, root = document.documentElement, still = root.classList.contains("still");
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), mix = (a, b, k) => a + (b - a) * k;
  const ease = v => v * v * v * (v * (v * 6 - 15) + 10), damp = (a, b, k, dt) => b + (a - b) * Math.exp(-k * dt);
  let R = null, soft = false;
  try {
    const c = document.createElement("canvas"), gl = T && c.getContext("webgl2", { antialias: true, alpha: false, powerPreference: "high-performance" });
    if (gl) {
      const x = gl.getExtension("WEBGL_debug_renderer_info");
      soft = /basic render|swiftshader|llvmpipe|software/i.test(x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : "");
      const ask = new URLSearchParams(location.search).get("q"); if (ask) soft = ask === "low";  // ?q=high or ?q=low, for checking either look
      R = new T.WebGLRenderer({ canvas: c, context: gl });
      R.toneMapping = T.NoToneMapping; R.setPixelRatio(1); R.setScissorTest(true);
      R.shadowMap.enabled = true; R.shadowMap.type = T.PCFShadowMap;
    }
  } catch { R = null; }
  if (!R) { root.classList.add("no3d"); return { ok: false, still, clamp, mix, ease, damp }; }

  const THEME = {
    light: { bg: 0xe6e7e9, ink: "#17181a", dim: "#5d6166", solid: soft ? 0x3b3e43 : 0x26282b, pale: 0xf4f5f6, mid: 0x9da1a6, floor: 0x0c0d0e, glass: 0x7f858c, glassA: 0.3, sky: 0xffffff, ground: 0xb9bcc0, hemi: soft ? 1.55 : 0.95, key: soft ? 1.9 : 1.7, shade: 0.2 },
    dark: { bg: 0x141517, ink: "#f3f3f4", dim: "#a2a5aa", solid: 0xf0f1f2, pale: 0xf4f5f6, mid: 0x5b5f65, floor: 0x050506, glass: 0xc3c8ce, glassA: 0.2, sky: 0xdfe3e8, ground: 0x24262a, hemi: soft ? 1 : 0.55, key: soft ? 2.2 : 1.9, shade: 0.5 },
  };

  // A photo studio in miniature: soft boxes that show up as highlights on every surface.
  const env = soft ? null : (() => {
    const s = new T.Scene(), box = new T.BoxGeometry(1, 1, 1), add = (c, x, y, z, a, b, d) => { const m = new T.Mesh(box, new T.MeshBasicMaterial({ color: new T.Color(c, c, c), side: T.DoubleSide })); m.position.set(x, y, z); m.scale.set(a, b, d); s.add(m); };
    add(0.32, 0, 0, 0, 30, 20, 30); add(5, 0, 9, 0, 9, 0.2, 9); add(3, -13, 3, 2, 0.2, 8, 8); add(2, 13, 2, -4, 0.2, 5, 10); add(1.2, 0, 2, 14, 14, 3, 0.2);
    const p = new T.PMREMGenerator(R), t = p.fromScene(s, 0.03).texture; p.dispose(); return t;
  })();

  // Reflections are half the cost without a graphics card, so those devices get a plain matte surface.
  const mat = (color, { roughness = 0.42, metalness = 0.05, envMapIntensity = 0.5, ...o } = {}) => soft ? new T.MeshLambertMaterial({ color, ...o }) : new T.MeshStandardMaterial({ color, roughness, metalness, envMap: env, envMapIntensity, ...o });
  const block = (w, h, d, r = 0.04, seg = 2) => new T.RoundedBoxGeometry(w, h, d, seg, r);

  // ---------- views ----------
  const views = [], tmp = new T.Vector3(), ptr = { x: 0, y: 0, tx: 0, ty: 0 };
  let raf = 0, lastTick = 0, slow = 16, q = soft ? 0.8 : 1, held = 0, RW = 1, RH = 1;
  addEventListener("pointermove", e => { if (e.pointerType === "mouse") { ptr.tx = e.clientX / innerWidth - 0.5; ptr.ty = e.clientY / innerHeight - 0.5; } }, { passive: true });

  function view(canvas, { theme = "light", fov = 32, base = 1.6, bg, build }) {
    const th = { ...THEME[theme], ...(bg && { bg }) }, scene = new T.Scene(), cam = new T.PerspectiveCamera(fov, 1, 0.5, 120);
    scene.background = new T.Color(th.bg); scene.fog = new T.Fog(th.bg, 20, 46);
    scene.add(new T.HemisphereLight(th.sky, th.ground, th.hemi));
    const key = new T.DirectionalLight(0xffffff, th.key); key.position.set(-5, 11, 7); key.castShadow = true;
    key.shadow.mapSize.setScalar(soft ? 512 : 2048); key.shadow.radius = 5; key.shadow.bias = -0.0006; key.shadow.normalBias = 0.03;
    Object.assign(key.shadow.camera, { left: -11, right: 11, top: 9, bottom: -9, near: 1, far: 34 }); scene.add(key, key.target);
    const v = { canvas, th, scene, cam, key, w: 0, h: 0, last: 0, seen: false, dirty: true, labels: [], aspect: 1, g: canvas.getContext("2d", { alpha: false }) };
    // The camera backs off on narrow screens so the scene's width always fits.
    v.shoot = (pos, look, sway = 1) => {
      const k = Math.max(1, base / v.aspect), p = still ? 0 : sway;
      cam.position.set(look[0] + (pos[0] - look[0]) * k + ptr.x * 1.5 * p, look[1] + (pos[1] - look[1]) * k - ptr.y * 0.9 * p, look[2] + (pos[2] - look[2]) * k);
      cam.lookAt(...look); const d = Math.hypot(pos[0] - look[0], pos[1] - look[1], pos[2] - look[2]) * k; scene.fog.near = d + 6; scene.fog.far = d + 30;
    };
    v.label = (text, x, y, z, o) => v.labels.push([text, x, y, z, o || {}]);
    v.poke = () => { v.dirty = true; if (still && v.seen) paint(v, 10); else wake(); };
    v.ray = (cx, cy) => { const b = canvas.getBoundingClientRect(), r = new T.Raycaster(); r.setFromCamera(new T.Vector2((cx - b.left) / b.width * 2 - 1, 1 - (cy - b.top) / b.height * 2), cam); return r; };
    v.size = () => { v.w = canvas.clientWidth; v.h = canvas.clientHeight; if (!v.w || !v.h) return false; const d = Math.min(2, devicePixelRatio || 1), W = Math.round(v.w * d), H = Math.round(v.h * d); if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; } v.d = d; v.aspect = v.w / v.h; cam.aspect = v.aspect; return true; };
    v.size(); v.frame = build(v); views.push(v);
    new ResizeObserver(() => { if (v.size()) { if (still) paint(v, 10); else v.poke(); } }).observe(canvas);
    new IntersectionObserver(([e]) => { v.seen = e.isIntersecting; if (v.seen) v.poke(); }, { rootMargin: "60px" }).observe(canvas);
    return v;
  }

  // Draws one view. dt = 10 settles every movement at once, which is how stills are made.
  function paint(v, dt, target) {
    const out = target || v;
    v.labels.length = 0;
    if (!v.w || (v.frame(dt, still ? 0 : performance.now() / 1000) === false && !v.dirty && !target)) return;
    v.dirty = false;
    const W = Math.max(2, Math.round(out.w * out.d * q)), H = Math.max(2, Math.round(out.h * out.d * q));
    if (W > RW || H > RH) { RW = Math.max(W, RW); RH = Math.max(H, RH); R.setSize(RW, RH, false); }
    v.cam.updateProjectionMatrix(); R.setViewport(0, 0, W, H); R.setScissor(0, 0, W, H); R.render(v.scene, v.cam);
    const g = out.g; g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.imageSmoothingQuality = soft ? "low" : "high";
    g.drawImage(R.domElement, 1, RH - H + 1, W - 2, H - 2, 0, 0, out.canvas.width, out.canvas.height);
    g.setTransform(out.d, 0, 0, out.d, 0, 0); g.textBaseline = "middle"; g.lineJoin = "round";
    for (const [text, x, y, z, o] of v.labels) {
      const a = o.a ?? 1; if (a <= 0.02 || !text) continue;
      tmp.set(x, y, z).project(v.cam); if (tmp.z > 1) continue;
      const size = o.size || 14, X0 = (tmp.x + 1) / 2 * out.w + (o.dx || 0), Y = (1 - tmp.y) / 2 * out.h + (o.dy || 0);
      g.font = `${o.w || 500} ${size}px "Instrument Sans",system-ui,sans-serif`; g.globalAlpha = Math.min(1, a);
      const tw = g.measureText(text).width, al = o.align || "center", X = clamp(X0, (al === "left" ? 0 : al === "right" ? tw : tw / 2) + 12, out.w - (al === "left" ? tw : al === "right" ? 0 : tw / 2) - 12);
      g.textAlign = al; if (!o.plain) { g.lineWidth = 5; g.strokeStyle = o.halo || "#" + v.scene.background.getHexString(); g.globalAlpha *= 0.85; g.strokeText(text, X, Y); g.globalAlpha = Math.min(1, a); }
      g.fillStyle = o.color || (o.dim ? v.th.dim : v.th.ink); g.fillText(text, X, Y);
    }
    g.globalAlpha = 1;
  }

  function wake() { if (!raf && !still) { lastTick = 0; raf = requestAnimationFrame(tick); } }
  function tick(now) {
    raf = 0; if (document.hidden) return;
    const d = lastTick ? now - lastTick : 16; lastTick = now; slow += (Math.min(d, 120) - slow) * 0.06;
    if (slow > (soft ? 48 : 27) && now - held > 1500) { held = now; slow = 18; if (q > 0.55) q -= 0.1; }
    ptr.x = damp(ptr.x, ptr.tx, 3, d / 1000); ptr.y = damp(ptr.y, ptr.ty, 3, d / 1000);
    // Without a graphics card, scenes take turns at about 30 frames a second.
    let due = views.filter(v => v.seen && now - v.last >= (soft ? 31 : 0)); if (soft && due.length > 1) due = [due.reduce((a, b) => a.last < b.last ? a : b)];
    for (const v of due) { const dt = Math.min(0.1, (now - v.last) / 1000); v.last = now; paint(v, dt); }
    if (views.some(v => v.seen)) raf = requestAnimationFrame(tick);
  }
  document.addEventListener("visibilitychange", wake);
  document.fonts.ready.then(() => views.forEach(v => v.poke()));
  if (still) setInterval(() => { if (!document.hidden) views.forEach(v => { if (v.seen && !v.manual) paint(v, 10); }); }, 2000);

  // ---------- shared models ----------
  // The position: one solid slab of our own money and nine glass slabs of borrowed money.
  function rider(th, lev = RULES.leverage) {
    const g = new T.Group(), geo = block(0.15, 0.95, 0.95, 0.035), own = new T.Mesh(geo, mat(th.solid, { roughness: 0.3 }));
    const glass = new T.InstancedMesh(geo, mat(th.glass, { transparent: true, opacity: th.glassA, roughness: 0.12, envMapIntensity: 1.1, depthWrite: false }), lev - 1), m = new T.Matrix4();
    own.castShadow = true; glass.castShadow = true; g.add(own, glass); glass.frustumCulled = false;
    g.spread = gap => { const w = (lev - 1) * gap; own.position.x = w / 2; for (let i = 1; i < lev; i++) glass.setMatrixAt(i - 1, m.makeTranslation(w / 2 - i * gap, 0, 0)); glass.instanceMatrix.needsUpdate = true; };
    g.spread(0.2); return g;
  }
  // A solid ribbon through [x, y] points. Segments are stored in order, so it can be revealed bit by bit.
  function ribbon(pts, depth = 0.7, thick = 0.07) {
    const n = pts.length - 1, pos = new Float32Array(n * 48), nor = new Float32Array(n * 48), idx = new Uint32Array(n * 24); let p = 0, k = 0;
    const face = (a, b, c, d, N) => { const s = p / 3; for (const q of [a, b, c, d]) { pos.set(q, p); nor.set(N, p); p += 3; } idx.set([s, s + 1, s + 2, s, s + 2, s + 3], k); k += 6; };
    for (let i = 0; i < n; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], l = Math.hypot(x1 - x0, y1 - y0) || 1, nx = -(y1 - y0) / l, ny = (x1 - x0) / l, z = depth / 2, t = thick;
      face([x0, y0, z], [x1, y1, z], [x1, y1, -z], [x0, y0, -z], [nx, ny, 0]); face([x0, y0 - t, -z], [x1, y1 - t, -z], [x1, y1 - t, z], [x0, y0 - t, z], [-nx, -ny, 0]);
      face([x0, y0 - t, z], [x1, y1 - t, z], [x1, y1, z], [x0, y0, z], [0, 0, 1]); face([x0, y0, -z], [x1, y1, -z], [x1, y1 - t, -z], [x0, y0 - t, -z], [0, 0, -1]);
    }
    const g = new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(pos, 3)); g.setAttribute("normal", new T.BufferAttribute(nor, 3)); g.setIndex(new T.BufferAttribute(idx, 1)); return g;
  }
  // Many copies of one shape, each with its own place, size and turn.
  function many(geo, material, n) {
    const m = new T.InstancedMesh(geo, material, n), o = new T.Object3D(); m.frustumCulled = false; m.castShadow = m.receiveShadow = true;
    m.put = (i, x, y, z, sx, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0) => { o.position.set(x, y, z); o.scale.set(Math.max(sx, 1e-4), Math.max(sy, 1e-4), Math.max(sz, 1e-4)); o.rotation.set(rx, ry, rz); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.instanceMatrix.needsUpdate = true; };
    for (let i = 0; i < n; i++) m.put(i, 0, -99, 0, 0); return m;
  }
  function ground(v, y) { const m = new T.Mesh(new T.PlaneGeometry(90, 60), new T.ShadowMaterial({ opacity: v.th.shade })); m.rotation.x = -Math.PI / 2; m.position.y = y; m.receiveShadow = true; v.scene.add(m); return m; }

  return { ok: true, still, soft, T, THEME, view, paint, mat, block, rider, ribbon, many, ground, clamp, mix, ease, damp, views, R, get quality() { return q; }, set quality(v) { q = v; } };
})();
