import * as THREE from 'three';

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

// Random maze: 1 = wall, 0 = path. w and h must be odd.
export function genMaze(w, h) {
  const g = Array.from({ length: h }, () => Array(w).fill(1));
  g[1][1] = 0;
  const st = [[1, 1]];
  while (st.length) {
    const [x, y] = st[st.length - 1];
    const n = [[2, 0], [-2, 0], [0, 2], [0, -2]]
      .filter(([dx, dy]) => g[y + dy]?.[x + dx] === 1)
      .sort(() => Math.random() - 0.5);
    if (!n.length) { st.pop(); continue; }
    const [dx, dy] = n[0];
    g[y + dy / 2][x + dx / 2] = 0; g[y + dy][x + dx] = 0;
    st.push([x + dx, y + dy]);
  }
  for (let i = 0; i < (w * h) / 10; i++)
    g[1 + Math.floor(Math.random() * (h - 2))][1 + Math.floor(Math.random() * (w - 2))] = 0;
  return g;
}

// Grid movement: entities glide between cell centres and can turn only at centres.
function step(e, dt, speed, wall, choose) {
  let d = speed * dt;
  const o = e.want;
  if (o && (o[0] || o[1]) && o[0] === -e.dir[0] && o[1] === -e.dir[1]) e.dir = o;
  while (d > 1e-9) {
    const cx = Math.round(e.x), cy = Math.round(e.y);
    const at = Math.abs(e.x - cx) + Math.abs(e.y - cy) < 1e-6;
    let dist = 1;
    if (at) {
      e.x = cx; e.y = cy;
      if (choose) choose(e);
      if (e.want && !wall(cx + e.want[0], cy + e.want[1])) e.dir = e.want;
      if ((!e.dir[0] && !e.dir[1]) || wall(cx + e.dir[0], cy + e.dir[1])) { e.dir = [0, 0]; return; }
    } else {
      dist = e.dir[0]
        ? (e.dir[0] > 0 ? Math.ceil(e.x) - e.x : e.x - Math.floor(e.x))
        : (e.dir[1] > 0 ? Math.ceil(e.y) - e.y : e.y - Math.floor(e.y));
    }
    const m = Math.min(d, dist);
    e.x += e.dir[0] * m; e.y += e.dir[1] * m; d -= m;
  }
}

export function createGame(el, { getMaze, onState, onOver }) {
  const S = { score: 0, level: 1, lives: 3, msg: '' };
  const emit = () => onState({ ...S });
  let L = null, status = 'loading', dead = false, lastDir = [0, -1], camMode = 0, raf;
  let last = performance.now();

  // ---- three.js setup
  const R = new THREE.WebGLRenderer({ antialias: true });
  R.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  el.appendChild(R.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x05060f);
  scene.fog = new THREE.Fog(0x05060f, 22, 60);
  const cam = new THREE.PerspectiveCamera(55, 1, 0.1, 200);
  scene.add(new THREE.AmbientLight(0x8890ff, 0.9));
  const sun = new THREE.DirectionalLight(0xffffff, 0.8);
  sun.position.set(5, 12, 6); scene.add(sun);
  const M = (c, e, x = {}) => new THREE.MeshStandardMaterial({ color: c, emissive: e, roughness: 0.5, ...x });
  const wallM = M(0xcdb4ff, 0x8a5cff, { transparent: true, opacity: 0.1, depthWrite: false }), dotM = M(0xffd9a0, 0xffb060), ppM = M(0xffee00, 0xffcc00);
  const pacM = M(0xffee00, 0x886600), frozenM = M(0x4466ff, 0x1122aa);
  const ghM = [0xff3b3b, 0xff9ad5, 0x3be8ff, 0xffa63b].map(c => M(c, 0x222222));
  const fit = () => {
    const w = el.clientWidth, h = el.clientHeight;
    R.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix();
  };
  fit(); window.addEventListener('resize', fit);

  // ---- input
  const KM = { arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1], arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0] };
  const kd = e => {
    const k = e.key.toLowerCase();
    if (KM[k] && L) { L.p.want = KM[k]; e.preventDefault(); }
    if (k === 'c') camMode ^= 1;
  };
  let t0 = null;
  const ts = e => { t0 = e.touches[0]; };
  const te = e => {
    if (!t0 || !L) return;
    const t = e.changedTouches[0], dx = t.clientX - t0.clientX, dy = t.clientY - t0.clientY;
    if (Math.abs(dx) + Math.abs(dy) > 20) L.p.want = Math.abs(dx) > Math.abs(dy) ? [Math.sign(dx), 0] : [0, Math.sign(dy)];
  };
  window.addEventListener('keydown', kd);
  el.addEventListener('touchstart', ts); el.addEventListener('touchend', te);

  const say = m => { S.msg = m; emit(); setTimeout(() => { if (S.msg === m) { S.msg = ''; emit(); } }, 2500); };
  const wall = (x, y) => !L.grid[y] || L.grid[y][x] !== 0;

  // normal ghost: at each junction head toward the player (20% random)
  const chase = e => {
    const q = L.p, ok = DIRS.filter(d => !wall(e.x + d[0], e.y + d[1]));
    const f = ok.filter(d => !((e.dir[0] || e.dir[1]) && d[0] === -e.dir[0] && d[1] === -e.dir[1]));
    const c = f.length ? f : ok;
    const dist = d => Math.hypot(e.x + d[0] - q.x, e.y + d[1] - q.y);
    e.want = Math.random() < 0.2 ? c[(Math.random() * c.length) | 0] : c.reduce((a, b) => (dist(b) < dist(a) ? b : a));
  };

  // ---- build a level
  async function load() {
    status = 'loading';
    const grid = await getMaze(S.level);
    if (dead) return;
    if (L) scene.remove(L.g);
    const h = grid.length, w = grid[0].length, g = new THREE.Group();
    scene.add(g);
    const wx = x => x - w / 2 + 0.5, wz = y => y - h / 2 + 0.5;
    const walls = [], open = [];
    grid.forEach((r, y) => r.forEach((v, x) => (v ? walls : open).push([x, y])));
    // walls: see-through light-purple glass + an outline along every side that faces a corridor
const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), wallM, walls.length);
const m4 = new THREE.Matrix4();
walls.forEach(([x, y], i) => { m4.setPosition(wx(x), 0.5, wz(y)); im.setMatrixAt(i, m4); });
g.add(im);
const pts = [];
walls.forEach(([x, y]) => {
  DIRS.forEach(([dx, dy]) => {
    if (grid[y + dy]?.[x + dx] === 1) return; // neighbour is also a wall: no line
    const cx = wx(x) + dx / 2, cz = wz(y) + dy / 2, tx = Math.abs(dy) / 2, tz = Math.abs(dx) / 2;
    [0, 1].forEach(hh => pts.push(cx - tx, hh, cz - tz, cx + tx, hh, cz + tz));
  });
});
const lg = new THREE.BufferGeometry();
lg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
g.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0xd9c4ff })));
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(w, h), M(0x160d2e, 0x000000));
    fl.rotation.x = -Math.PI / 2; g.add(fl);

    const dots = new Map(), dg = new THREE.SphereGeometry(0.12, 10, 8);
    open.forEach(([x, y]) => {
      if (x === 1 && y === 1) return;
      const m = new THREE.Mesh(dg, dotM);
      m.position.set(wx(x), 0.3, wz(y)); g.add(m); dots.set(x + ',' + y, m);
    });

    const pm = new THREE.Mesh(new THREE.SphereGeometry(0.38, 20, 16), pacM);
    g.add(pm);
    const p = { x: 1, y: 1, dir: [0, 0], want: null, mesh: pm };

    const far = open.filter(([x, y]) => x + y > (w + h) / 2).sort(() => Math.random() - 0.5);
    const gs = [];
    for (let i = 0; i < Math.min(1 + Math.ceil(S.level / 2), 5); i++) {
      const [x, y] = far[i % far.length];
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.38, 16, 12), ghM[i % 4]);
      g.add(m); gs.push({ x, y, sx: x, sy: y, dir: [0, 0], want: null, mesh: m, base: ghM[i % 4] });
    }
    // level 3+: the wall-walker (chases in a straight line, stops 4s every 7s)
    let wg = null;
    if (S.level >= 3) {
      const [x, y] = open.reduce((a, b) => (b[0] + b[1] > a[0] + a[1] ? b : a));
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.45, 1), M(0xb050ff, 0x6010c0, { transparent: true }));
      g.add(m); wg = { x, y, sx: x, sy: y, mesh: m, chase: true, c: 0 };
    }
    L = { g, grid, w, h, wx, wz, open, dots, p, gs, wg, t: 0, inv: 2, freeze: 0, pp: null, nextPP: 5 };
    status = 'play';
    say('Level ' + S.level + (wg ? ' — a ghost that walks through walls!' : ''));
  }

  function hit() {
    S.lives--; emit();
    if (S.lives <= 0) { status = 'over'; say('Game over'); onOver(S.score, S.level); return; }
    const l = L;
    l.inv = 2; Object.assign(l.p, { x: 1, y: 1, dir: [0, 0], want: null });
    l.gs.forEach(g => Object.assign(g, { x: g.sx, y: g.sy, dir: [0, 0] }));
    if (l.wg) Object.assign(l.wg, { x: l.wg.sx, y: l.wg.sy, c: 0, chase: false });
  }

  function update(dt) {
    const l = L, p = l.p;
    l.t += dt; l.inv = Math.max(0, l.inv - dt); l.freeze = Math.max(0, l.freeze - dt);
    if (p.dir[0] || p.dir[1]) lastDir = p.dir;
    step(p, dt, 4.2, wall);

    const rx = Math.round(p.x), ry = Math.round(p.y), k = rx + ',' + ry, d = l.dots.get(k);
    if (d && Math.hypot(p.x - rx, p.y - ry) < 0.4) { l.g.remove(d); l.dots.delete(k); S.score += 5; emit(); }

    // big yellow circle appears 5s after the level starts (and every 20s after being eaten)
    if (!l.pp && l.t >= l.nextPP) {
      const [x, y] = l.open[(Math.random() * l.open.length) | 0];
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 12), ppM);
      m.position.set(l.wx(x), 0.35, l.wz(y)); l.g.add(m); l.pp = { x, y, mesh: m };
      say('Big circle appeared!');
    }
    if (l.pp && Math.hypot(p.x - l.pp.x, p.y - l.pp.y) < 0.6) {
      l.g.remove(l.pp.mesh); l.pp = null; l.nextPP = l.t + 20;
      l.freeze = 4; S.score += 25; say('Enemies frozen for 4 seconds!');
    }

    const sp = 3 + Math.min(S.level, 6) * 0.2;
    if (l.freeze <= 0) l.gs.forEach(g => step(g, dt, sp, wall, chase));
    const w = l.wg;
    if (w && l.freeze <= 0) {
      w.c += dt;
      if (w.chase && w.c >= 7) { w.chase = false; w.c = 0; }
      else if (!w.chase && w.c >= 4) { w.chase = true; w.c = 0; }
      if (w.chase) {
        const dx = p.x - w.x, dy = p.y - w.y, n = Math.hypot(dx, dy) || 1;
        w.x += (dx / n) * 2.3 * dt; w.y += (dy / n) * 2.3 * dt;
      }
    }
    if (l.freeze <= 0 && l.inv <= 0 &&
        (l.gs.some(g => Math.hypot(g.x - p.x, g.y - p.y) < 0.65) ||
         (w && w.chase && Math.hypot(w.x - p.x, w.y - p.y) < 0.6))) return hit();
    if (!l.dots.size) { S.score += 100; S.level++; emit(); load(); }
  }

  function sync() {
    const { p, gs, wg, wx, wz } = L;
    p.mesh.position.set(wx(p.x), 0.4, wz(p.y));
    p.mesh.visible = L.inv <= 0 || Math.floor(L.t * 10) % 2 === 0;
    gs.forEach(g => {
      g.mesh.position.set(wx(g.x), 0.4 + Math.sin(L.t * 6) * 0.05, wz(g.y));
      g.mesh.material = L.freeze > 0 ? frozenM : g.base;
    });
    if (wg) {
      wg.mesh.position.set(wx(wg.x), 0.5 + Math.sin(L.t * 3) * 0.15, wz(wg.y));
      wg.mesh.material.opacity = wg.chase && L.freeze <= 0 ? 0.95 : 0.3;
      wg.mesh.rotation.y += 0.05;
    }
    if (L.pp) L.pp.mesh.scale.setScalar(1 + Math.sin(L.t * 8) * 0.2);
  }

  const tgt = new THREE.Vector3(), want = new THREE.Vector3();
  function camUpdate(dt) {
    const { p, w, h } = L, m = Math.max(w, h);
    if (camMode === 0) { want.set(0, m * 0.95, m * 0.55); tgt.set(0, 0, 0); }
    else {
      const px = L.wx(p.x), pz = L.wz(p.y);
      want.set(px - lastDir[0] * 3.5, 4.5, pz - lastDir[1] * 3.5);
      tgt.set(px + lastDir[0] * 2, 0, pz + lastDir[1] * 2);
    }
    cam.position.lerp(want, Math.min(1, dt * 4)); cam.lookAt(tgt);
  }

  function loop(now) {
    if (dead) return;
    raf = requestAnimationFrame(loop);
    const dt = Math.min((now - last) / 1000, 0.05); last = now;
    if (L) { if (status === 'play') update(dt); sync(); camUpdate(dt); }
    R.render(scene, cam);
  }
  load(); emit(); raf = requestAnimationFrame(loop);

  return {
    dispose() {
      dead = true; cancelAnimationFrame(raf);
      window.removeEventListener('resize', fit); window.removeEventListener('keydown', kd);
      el.removeEventListener('touchstart', ts); el.removeEventListener('touchend', te);
      R.dispose(); R.domElement.remove();
    },
  };
}
