(() => {
'use strict';

// ---------- Constantes ----------
const DIR = 'imagenscalipso/';
const FILES = ['0hm', '1hm', '2hm', '3hm', '4hm', 'barco1', 'barco2', 'barco3', 'bussola', 'calipso', 'doca',
  'hmapa', 'hmespada', 'hmlupa', 'hmluz', 'ilha1', 'ilha2', 'ilha3', 'ilha4', 'ilhacalipso', 'jogar1', 'jogar2',
  'leme', 'monstro1', 'mosntro2', 'nome1', 'nome2', 'onda1', 'torre1', 'torre2', 'vortex'];

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
const ORIG = 2048;        // tamanho original dos sprites
const MASTER = 640;       // os originais são descartados após reduzir para este tamanho
// Unidade de referência: "px" de uma tela 1080p. K = px de referência por px original.
const K = 0.3456;
const REF = f => ORIG * f * K;
const SIZE = {
  boat: REF(1 / 4), island: REF(1 / 4) * 3, dock: REF(1 / 7) * 1.2, char: REF(1 / 6), tower: REF(1 / 5),
  hud: REF(1 / 3), vortex: REF(1 / 6), monster: REF(1 / 5),
};
const ISLAND_R = SIZE.island / 2;
const ISLAND_BARRIER = ISLAND_R * 0.95;
const BOAT_R = SIZE.boat * 0.28;
const MONSTER_R = SIZE.monster * 0.3;
const VORTEX_R = SIZE.vortex * 0.3;
const DOCK_START = ISLAND_R * 0.8;          // doca sobrepõe 20% da ilha
const DOCK_LEN = SIZE.dock * 0.85;
const DOCK_HALF_W = SIZE.dock * 0.2;

const WORLD_R = 2600;
// Centro máximo da ilha: ilha + doca + espaço para o barco ficam dentro do mundo
const ISLAND_LIM = WORLD_R - ISLAND_R - SIZE.dock - 2 * BOAT_R;
const ZOOM_PLAY = 1.15;
const INTRO_TIME = 1.6;
const SEA_STEP = 4;                 // s por grau de rotação
const WAVE_SPEED = 40;              // px/s das ondas na direção do mar
const RECRUIT_FLY = 0.35;           // s para o recruta voar até o barco
const ANIM = 0.3;
const BOAT_MIN = 84.5, BOAT_MAX = 169;
const MONSTER_SPEED = 40;
const KNOCK = 80, KNOCK_TIME = 0.2, INVULN = 1.5;
const LIGHT_SPEED = 200, LIGHT_EVERY = 10;
const ISLAND_MIN_SPEED = 4, ISLAND_MAX_SPEED = 20;
const WHEEL_MAX = Math.PI;          // leme gira até ±180°
const WHEEL_KEY_SPEED = Math.PI * 1.2;
const TURN_RATE = Math.PI / 8;      // rad/s com leme no máximo
const VORTEX_SPIN = -Math.PI;       // anti-horário
const TOWER_COLORS = ['#ffe14d', '#ff5c8a', '#5cff9d', '#5cc8ff', '#c77dff'];
const TRAIL_EVERY = 0.4;            // s entre amostras do minimapa
const TRAIL_LIFE = 30;              // s até a região vista sumir do minimapa
const SEA_COLOR = '#14306b';
const HM_TYPES = ['hmapa', 'hmespada', 'hmlupa', 'hmluz'];

// ---------- Utilidades ----------
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const mod = (a, n) => ((a % n) + n) % n;
const ease = t => t * t * (3 - 2 * t);
const dirX = a => Math.sin(a);
const dirY = a => -Math.cos(a);
function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [arr[i], arr[j]] = [arr[j], arr[i]]; }
  return arr;
}
function makeCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
// Redução em etapas de 1/2 para manter qualidade sem custo em tempo de jogo.
function downscale(src, size) {
  size = Math.max(1, Math.round(size));
  let cur = src, w = src.width;
  while (w / 2 >= size) {
    w = Math.floor(w / 2);
    const c = makeCanvas(w, w), g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(cur, 0, 0, w, w);
    cur = c;
  }
  const c = makeCanvas(size, size), g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(cur, 0, 0, size, size);
  return c;
}
function distSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy), 0, 1);
  return Math.hypot(px - ax - dx * t, py - ay - dy * t);
}

// ---------- Canvas / layout ----------
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d', { alpha: false });
const popup = document.getElementById('popup');
const popupText = document.getElementById('popupText');
const popupBtn = document.getElementById('popupBtn');
const popupArt = document.getElementById('popupArt');

let W = 0, H = 0, dpr = 1, U = 1, barH = 0, tilePx = 1;
const masters = {};
const spr = {};
let wavePat = null;
let loaded = 0, ready = false;

function layout() {
  W = window.innerWidth; H = window.innerHeight;
  dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  U = Math.min(H, W * 0.75) / 1080;
  barH = Math.round(SIZE.hud * U * 1.06);
  if (ready) buildCaches();
}

// Sprites pré-escalados no tamanho de tela final (apenas no carregamento/resize).
function buildCaches() {
  const s = U * ZOOM_PLAY * dpr;
  const put = (name, px) => { spr[name] = downscale(masters[name], Math.min(px, MASTER)); };
  ['barco1', 'barco2', 'barco3'].forEach(n => put(n, SIZE.boat * s));
  ['ilha1', 'ilha2', 'ilha3', 'ilha4', 'ilhacalipso'].forEach(n => put(n, SIZE.island * s));
  put('doca', SIZE.dock * s);
  [...HM_TYPES, 'calipso'].forEach(n => put(n, SIZE.char * s));
  ['torre1', 'torre2'].forEach(n => put(n, SIZE.tower * s));
  put('vortex', SIZE.vortex * s);
  ['monstro1', 'mosntro2'].forEach(n => put(n, SIZE.monster * s));
  put('leme', barH * 2 * dpr);
  ['bussola', '0hm', '1hm', '2hm', '3hm', '4hm'].forEach(n => put(n, SIZE.hud * U * dpr));
  const t = titleSizes();
  ['nome1', 'nome2'].forEach(n => put(n, t.nome * dpr));
  ['jogar1', 'jogar2'].forEach(n => put(n, t.jogar * dpr));

  tilePx = Math.max(16, Math.ceil(W / 6 * ZOOM_PLAY * dpr));
  const c = makeCanvas(tilePx, tilePx), g = c.getContext('2d');
  g.fillStyle = SEA_COLOR; g.fillRect(0, 0, tilePx, tilePx);
  g.imageSmoothingQuality = 'high';
  g.drawImage(masters.onda1, 0, 0, tilePx, tilePx);
  wavePat = ctx.createPattern(c, 'repeat');
}

function titleSizes() {
  const jogar = Math.min(H * 0.35, W * 0.4);
  const nome = Math.min(H * 0.45, W * 0.5);
  return { jogar, nome, nomeY: H / 2 - jogar * 0.18 - nome * 0.42 };
}

let resizeTimer = 0;
window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(layout, 150); });

// ---------- Carregamento (concorrência limitada para não estourar memória) ----------
function loadImage(name) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Falha ao carregar ' + name));
    img.src = DIR + name + '.png';
  });
}
async function loadAll() {
  const queue = FILES.slice();
  const worker = async () => {
    while (queue.length) {
      const name = queue.shift();
      const img = await loadImage(name);
      const c = makeCanvas(img.naturalWidth, img.naturalHeight);
      c.getContext('2d').drawImage(img, 0, 0);
      masters[name] = downscale(c, MASTER);
      img.src = '';
      loaded++;
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
}

// ---------- Estado do jogo ----------
let G = null;

function newGame() {
  G = {
    phase: 'title', t: 0, introT: 0,
    zoom: 1, vigK: 0, barK: 0, titleAlpha: 1, lupaK: 0,
    seaAngle: 0,
    boat: { x: 0, y: 0, h: 0, hits: 0, inv: 0, kbx: 0, kby: 0, kbt: 0, vlock: -1 },
    wheel: 0,
    cam: { x: 0, y: 0 },
    ocean: { x: 0, y: 0 },
    crew: [],
    islands: [], vortices: [], monsters: [], lights: [], flyers: [],
    trail: [], trailT: 0, towerCount: 0,
  };
  makeVortices();
  makeIslands();
  syncMonsters();
  hidePopup();
}

function makeVortices() {
  for (let tries = 0; tries < 200; tries++) {
    const rp = rand(800, 1300);
    const maxC = WORLD_R * 0.85 - rp;
    const ca = rand(0, TAU), cr = Math.sqrt(Math.random()) * maxC;
    const cx = Math.cos(ca) * cr, cy = Math.sin(ca) * cr;
    const rot = rand(0, TAU);
    const v = [];
    for (let i = 0; i < 5; i++) {
      const a = rot + i * TAU / 5;
      const x = cx + dirX(a) * rp, y = cy + dirY(a) * rp;
      v.push({ x, y, hx: x, hy: y });
    }
    if (v.every(p => Math.hypot(p.x, p.y) > 450) || tries === 199) { G.vortices = v; return; }
  }
}

function makeIslands() {
  const hms = shuffle(HM_TYPES.slice());
  const defs = [
    ...['ilha1', 'ilha2', 'ilha3', 'ilha4'].map((img, i) => ({ img, hm: hms[i], calipso: false })),
    { img: 'ilhacalipso', hm: null, calipso: true },
  ];
  let minD = 2 * (ISLAND_R + SIZE.dock) + 400;
  for (const d of defs) {
    let x = 0, y = 0;
    for (let tries = 0; ; tries++) {
      const a = rand(0, TAU), r = Math.sqrt(Math.random()) * ISLAND_LIM;
      x = Math.cos(a) * r; y = Math.sin(a) * r;
      const ok = Math.hypot(x, y) > ISLAND_R + SIZE.dock + 600 &&
        G.islands.every(o => Math.hypot(o.x - x, o.y - y) > minD) &&
        G.vortices.every(v => Math.hypot(v.x - x, v.y - y) > ISLAND_R + SIZE.dock + VORTEX_R + 150);
      if (ok || tries > 3000) break;
      if (tries % 100 === 99) minD *= 0.9;
    }
    G.islands.push({
      ...d, x, y, rot: rand(0, TAU), dock: rand(0, TAU),
      speed: rand(ISLAND_MIN_SPEED, ISLAND_MAX_SPEED), target: rand(ISLAND_MIN_SPEED, ISLAND_MAX_SPEED),
      retarget: rand(2, 5), tower: false, lightT: 0,
    });
  }
}

function spawnMonster() {
  const b = G.boat;
  let x = 0, y = 0, best = -1;
  for (let tries = 0; tries < 60; tries++) {
    const a = rand(0, TAU), r = Math.sqrt(Math.random()) * (WORLD_R - MONSTER_R);
    const px = Math.cos(a) * r, py = Math.sin(a) * r;
    if (G.islands.some(i => Math.hypot(i.x - px, i.y - py) < ISLAND_BARRIER + MONSTER_R)) continue;
    const d = Math.hypot(px - b.x, py - b.y);
    if (d > best) { best = d; x = px; y = py; }
    if (d > 1300) break;
  }
  G.monsters.push({ x, y });
}
function syncMonsters() { while (G.monsters.length < 1 + G.crew.length) spawnMonster(); }

const has = hm => G.crew.includes(hm);

// ---------- Entrada ----------
const keys = { left: false, right: false };
let drag = null;

window.addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (k === 'a' || k === 'arrowleft') keys.left = true;
  else if (k === 'd' || k === 'arrowright') keys.right = true;
  else if ((k === 'enter' || k === ' ') && G && ready && !e.repeat) {
    e.preventDefault();
    if (!popup.classList.contains('hidden') && popupAction) popupAction();
    else if (G.phase === 'title') startStory();
  }
});
window.addEventListener('keyup', e => {
  const k = e.key.toLowerCase();
  if (k === 'a' || k === 'arrowleft') keys.left = false;
  else if (k === 'd' || k === 'arrowright') keys.right = false;
});
window.addEventListener('blur', () => { keys.left = keys.right = false; drag = null; });

// Centro do leme na borda inferior da tela: só a metade de cima aparece.
function wheelCenter() { return { x: barH * 1.05, y: H + barH * (1 - G.barK) }; }

canvas.addEventListener('pointerdown', e => {
  if (!ready || !G) return;
  if (G.phase === 'title') {
    const t = titleSizes();
    if (Math.abs(e.clientX - W / 2) < t.jogar * 0.42 && Math.abs(e.clientY - H / 2) < t.jogar * 0.17) startStory();
    return;
  }
  if (G.phase !== 'play') return;
  const c = wheelCenter();
  if (Math.hypot(e.clientX - c.x, e.clientY - c.y) < barH * 1.05) {
    drag = { last: Math.atan2(e.clientY - c.y, e.clientX - c.x) };
    canvas.setPointerCapture(e.pointerId);
  }
});
canvas.addEventListener('pointermove', e => {
  if (!ready || !G) return;
  if (drag) {
    const c = wheelCenter();
    const a = Math.atan2(e.clientY - c.y, e.clientX - c.x);
    let d = a - drag.last;
    if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU;
    G.wheel = clamp(G.wheel + d, -WHEEL_MAX, WHEEL_MAX);
    drag.last = a;
  } else if (G.phase === 'title') {
    const t = titleSizes();
    canvas.style.cursor = Math.abs(e.clientX - W / 2) < t.jogar * 0.42 && Math.abs(e.clientY - H / 2) < t.jogar * 0.17 ? 'pointer' : 'default';
  } else {
    const c = wheelCenter();
    canvas.style.cursor = Math.hypot(e.clientX - c.x, e.clientY - c.y) < barH * 1.05 ? 'grab' : 'default';
  }
});
const endDrag = () => { drag = null; };
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);

function startStory() { G.phase = 'story'; G.titleAlpha = 0; canvas.style.cursor = 'default'; showStory(0); }
function startIntro() {
  G.phase = 'intro'; G.introT = 0; hidePopup();
  // Compensa o deslocamento do centro da vista para as ondas não "pularem".
  const d = -barH / 2 / (U * G.zoom), c = Math.cos(G.seaAngle), s = Math.sin(G.seaAngle);
  G.ocean.x += d * s; G.ocean.y += d * c;
}

// ---------- Popups ----------
const STORY = [
  { text: 'Era uma vez um capitão pirata muito arrogante e muito mal que matou todos os tripulantes.' },
  { text: 'Isso deixou a Calipso muito brava.', img: 'calipso' },
  { text: 'E transformou você no próprio barco, destinado a vagar sozinho e perdido no grande mar. ' +
      'Recrute novos tripulantes e depois mostre pra Calipso que você aprendeu a lição.', img: 'barco1' },
  { text: 'Cada tripulante tem um poder:', btn: 'Começar', img: [
    { img: 'hmespada', name: 'Espadachim', power: 'protege o navio' },
    { img: 'hmlupa', name: 'Vigia', power: 'aumenta a visão' },
    { img: 'hmapa', name: 'Cartógrafo', power: 'sabe o caminho' },
    { img: 'hmluz', name: 'Mago', power: 'cria torres de luz' },
  ] },
];
let popupAction = null;

function openPopup(text, btn, img, action) {
  const list = Array.isArray(img);
  const cell = 180, w = list ? cell * img.length : cell, h = list ? cell + 60 : cell;
  popupArt.width = w; popupArt.height = h;
  popupArt.style.width = w + 'px'; popupArt.style.height = h + 'px';
  popupArt.style.maxWidth = '100%';
  popupArt.style.display = img ? 'block' : 'none';
  const g = popupArt.getContext('2d');
  g.imageSmoothingQuality = 'high';
  if (list) {
    g.fillStyle = '#000'; g.textAlign = 'center'; g.textBaseline = 'top';
    img.forEach((c, i) => {
      const x = i * cell;
      g.drawImage(masters[c.img], x + 15, 0, cell - 30, cell - 30);
      g.font = 'bold 20px "Comic Sans MS", cursive';
      g.fillText(c.name, x + cell / 2, cell - 24);
      g.font = '17px "Comic Sans MS", cursive';
      g.fillText(c.power, x + cell / 2, cell + 4);
    });
  } else if (img) {
    g.drawImage(masters[img], 0, 0, w, h);
  }
  // A imagem fica abaixo do texto nos popups da história
  popupText.after(popupArt);
  popupText.textContent = text;
  popupBtn.textContent = btn;
  popupAction = action;
  popup.classList.remove('hidden');
}
function showStory(i) {
  const s = STORY[i];
  const last = i === STORY.length - 1;
  openPopup(s.text, s.btn || 'Próximo', s.img, last ? startIntro : () => showStory(i + 1));
}
function showPopup(kind) {
  G.phase = 'popup';
  drag = null;
  if (kind === 'win') openPopup('Calipso aceita o arrependimento do capitão.', 'Retirar maldição', 'calipso', newGame);
  else openPopup('O monstro afundou o barco...', 'Começar do zero', 'monstro1', newGame);
}
function hidePopup() { popup.classList.add('hidden'); }
popupBtn.addEventListener('click', () => { if (popupAction) popupAction(); });

// ---------- Atualização ----------
function vignetteTarget() { return 2 * SIZE.boat * U * G.zoom * (1 + 1.1 * G.lupaK); }
function vignetteRadius() {
  const full = Math.hypot(W, H);
  return full + (vignetteTarget() - full) * G.vigK;
}
// A vinheta já nasce centralizada na área de jogo final (acima da barra).
function viewCenter() { return { x: W / 2, y: H / 2 - (G.phase === 'title' || G.phase === 'story' ? 0 : barH / 2) }; }

function update(dt) {
  if (G.phase === 'popup') return;
  G.t += dt;
  G.seaAngle = Math.floor(G.t / SEA_STEP) * DEG;
  // Ondas deslizam na direção do mar ("para cima" no referencial do oceano)
  G.ocean.y = mod(G.ocean.y + WAVE_SPEED * dt, (W / 6) / U);

  if (G.phase === 'intro') {
    G.introT += dt;
    const k = ease(Math.min(1, G.introT / INTRO_TIME));
    G.zoom = 1 + (ZOOM_PLAY - 1) * k;
    G.vigK = k;
    if (G.introT >= INTRO_TIME) G.phase = 'play';
    return;
  }
  if (G.phase !== 'play') return;
  if (G.barK < 1) G.barK = Math.min(1, G.barK + dt / 0.4);

  const b = G.boat;
  const cx = dirX(G.seaAngle), cy = dirY(G.seaAngle);

  if (has('hmlupa')) G.lupaK = Math.min(1, G.lupaK + dt * 1.5);

  // Leme e barco
  if (keys.left) G.wheel -= WHEEL_KEY_SPEED * dt;
  if (keys.right) G.wheel += WHEEL_KEY_SPEED * dt;
  G.wheel = clamp(G.wheel, -WHEEL_MAX, WHEEL_MAX);
  b.h += (G.wheel / WHEEL_MAX) * TURN_RATE * dt;
  const fx = dirX(b.h), fy = dirY(b.h);
  const spd = (BOAT_MIN + BOAT_MAX) / 2 + (BOAT_MAX - BOAT_MIN) / 2 * (fx * cx + fy * cy);
  b.x += fx * spd * dt; b.y += fy * spd * dt;
  if (b.kbt > 0) { const s = Math.min(dt, b.kbt); b.x += b.kbx * s; b.y += b.kby * s; b.kbt -= s; }
  if (b.inv > 0) b.inv -= dt;

  // Ilhas
  for (const isl of G.islands) {
    isl.retarget -= dt;
    if (isl.retarget <= 0) { isl.target = rand(ISLAND_MIN_SPEED, ISLAND_MAX_SPEED); isl.retarget = rand(2, 5); }
    isl.speed += (isl.target - isl.speed) * Math.min(1, dt);
    isl.x += cx * isl.speed * dt; isl.y += cy * isl.speed * dt;
    // Ao sair do mundo, reaparece do lado oposto, ainda dentro
    const d = Math.hypot(isl.x, isl.y);
    if (d > ISLAND_LIM) { const f = -(ISLAND_LIM - 5) / d; isl.x *= f; isl.y *= f; }
  }
  const minIsl = 2 * (ISLAND_R + SIZE.dock);
  for (let i = 0; i < G.islands.length; i++) {
    for (let j = i + 1; j < G.islands.length; j++) {
      const a = G.islands[i], c = G.islands[j];
      const dx = c.x - a.x, dy = c.y - a.y, d = Math.hypot(dx, dy) || 1;
      if (d < minIsl) {
        const p = (minIsl - d) / 2 / d;
        a.x -= dx * p; a.y -= dy * p; c.x += dx * p; c.y += dy * p;
      }
    }
  }
  for (const isl of G.islands) {
    const d = Math.hypot(isl.x, isl.y);
    if (d > ISLAND_LIM) { isl.x *= ISLAND_LIM / d; isl.y *= ISLAND_LIM / d; }
  }

  // Colisões do barco com ilhas e docas
  for (const isl of G.islands) {
    const dx = b.x - isl.x, dy = b.y - isl.y, d = Math.hypot(dx, dy) || 1;
    const touchIsland = d < ISLAND_BARRIER + BOAT_R + 2;
    if (d < ISLAND_BARRIER + BOAT_R) {
      const p = (ISLAND_BARRIER + BOAT_R - d) / d;
      b.x += dx * p; b.y += dy * p;
    }
    const ox = dirX(isl.dock), oy = dirY(isl.dock);
    const touchDock = distSeg(b.x, b.y,
      isl.x + ox * DOCK_START, isl.y + oy * DOCK_START,
      isl.x + ox * (DOCK_START + DOCK_LEN), isl.y + oy * (DOCK_START + DOCK_LEN)) < BOAT_R + DOCK_HALF_W;

    if (touchDock && isl.hm) {
      G.crew.push(isl.hm);
      G.flyers.push({ img: isl.hm, x: isl.x, y: isl.y, t: 0 });
      isl.hm = null;
      syncMonsters();
    }
    if (touchDock && !isl.tower && has('hmluz')) {
      isl.tower = true; isl.lightT = 0;
      isl.color = TOWER_COLORS[G.towerCount++ % TOWER_COLORS.length];
    }
    if (isl.calipso && (touchIsland || touchDock) && G.crew.length === HM_TYPES.length) { showPopup('win'); return; }
  }

  // Limite do mundo
  const bd = Math.hypot(b.x, b.y), bl = WORLD_R - BOAT_R;
  if (bd > bl) { b.x *= bl / bd; b.y *= bl / bd; }

  // Vórtices ficam fixos no mapa
  if (b.vlock >= 0) {
    const v = G.vortices[b.vlock];
    if (Math.hypot(v.x - b.x, v.y - b.y) > VORTEX_R + BOAT_R) b.vlock = -1;
  }
  for (let i = 0; i < G.vortices.length; i++) {
    if (i === b.vlock) continue;
    const v = G.vortices[i];
    if (Math.hypot(v.x - b.x, v.y - b.y) < VORTEX_R + BOAT_R * 0.5) {
      let j = (Math.random() * 4) | 0; if (j >= i) j++;
      const dest = G.vortices[j];
      b.x = dest.x; b.y = dest.y; b.vlock = j; b.kbt = 0;
      moveCamera(b.x - G.cam.x, b.y - G.cam.y);
      break;
    }
  }

  // Monstros
  for (let i = G.monsters.length - 1; i >= 0; i--) {
    const m = G.monsters[i];
    let dx = b.x - m.x, dy = b.y - m.y, d = Math.hypot(dx, dy) || 1;
    m.x += dx / d * MONSTER_SPEED * dt; m.y += dy / d * MONSTER_SPEED * dt;
    if (pushOutOfIslands(m, MONSTER_R)) slideAround(m, b, dt);
    const md = Math.hypot(m.x, m.y), ml = WORLD_R - MONSTER_R;
    if (md > ml) { m.x *= ml / md; m.y *= ml / md; }
    dx = b.x - m.x; dy = b.y - m.y; d = Math.hypot(dx, dy) || 1;
    if (d < BOAT_R + MONSTER_R) {
      if (has('hmespada')) {
        G.monsters.splice(i, 1);
        spawnMonster();
      } else if (b.inv <= 0) {
        b.hits++;
        if (b.hits >= 2) { showPopup('lose'); return; }
        b.kbx = dx / d * KNOCK / KNOCK_TIME; b.kby = dy / d * KNOCK / KNOCK_TIME; b.kbt = KNOCK_TIME;
        b.inv = INVULN;
      }
    }
  }

  // Minimapa: amostras da região vista, que expiram com o tempo
  G.trailT -= dt;
  if (G.trailT <= 0) {
    G.trailT = TRAIL_EVERY;
    G.trail.push({ x: G.cam.x, y: G.cam.y, r: vignetteRadius() / (U * G.zoom), t: G.t });
  }
  while (G.trail.length && G.t - G.trail[0].t > TRAIL_LIFE) G.trail.shift();

  // Torres e luzes
  for (let i = G.flyers.length - 1; i >= 0; i--) {
    G.flyers[i].t += dt / RECRUIT_FLY;
    if (G.flyers[i].t >= 1) G.flyers.splice(i, 1);
  }
  for (const isl of G.islands) {
    if (!isl.tower) continue;
    isl.lightT += dt;
    if (isl.lightT >= LIGHT_EVERY) { isl.lightT -= LIGHT_EVERY; G.lights.push({ isl, r: 0 }); }
  }
  for (let i = G.lights.length - 1; i >= 0; i--) {
    const l = G.lights[i];
    l.r += LIGHT_SPEED * dt;
    if (l.r >= Math.hypot(b.x - l.isl.x, b.y - l.isl.y) - BOAT_R) G.lights.splice(i, 1);
  }

  // Câmera: barco livre dentro de metade do raio da vinheta
  // Zona livre do barco: metade do raio da vinheta base (não cresce com o Vigia)
  const dz = SIZE.boat;
  const ex = b.x - G.cam.x, ey = b.y - G.cam.y, ed = Math.hypot(ex, ey);
  if (ed > dz) { const s = (ed - dz) / ed; moveCamera(ex * s, ey * s); }
}

function moveCamera(dx, dy) {
  G.cam.x += dx; G.cam.y += dy;
  const c = Math.cos(G.seaAngle), s = Math.sin(G.seaAngle);
  const T = (W / 6) / U;
  G.ocean.x = mod(G.ocean.x + dx * c + dy * s, T);
  G.ocean.y = mod(G.ocean.y - dx * s + dy * c, T);
}

function pushOutOfIslands(o, r) {
  let hit = false;
  for (const isl of G.islands) {
    const dx = o.x - isl.x, dy = o.y - isl.y, d = Math.hypot(dx, dy) || 1, min = ISLAND_BARRIER + r;
    if (d < min) { o.x += dx * (min - d) / d; o.y += dy * (min - d) / d; o.hitIsl = isl; hit = true; }
  }
  return hit;
}
// Evita que o monstro fique preso atrás de uma ilha.
function slideAround(m, b, dt) {
  const isl = m.hitIsl;
  const nx = m.x - isl.x, ny = m.y - isl.y, nd = Math.hypot(nx, ny) || 1;
  let tx = -ny / nd, ty = nx / nd;
  if (tx * (b.x - m.x) + ty * (b.y - m.y) < 0) { tx = -tx; ty = -ty; }
  m.x += tx * MONSTER_SPEED * dt; m.y += ty * MONSTER_SPEED * dt;
}

// ---------- Desenho ----------
function drawSpr(c, x, y, size, ang) {
  const co = Math.cos(ang) * dpr, si = Math.sin(ang) * dpr;
  ctx.setTransform(co, si, -si, co, x * dpr, y * dpr);
  ctx.drawImage(c, -size / 2, -size / 2, size, size);
}

function drawOcean(view) {
  const s = U * G.zoom, Tref = (W / 6) / U, k = Tref / tilePx, m = s * k;
  const ox = mod(G.ocean.x / k, tilePx), oy = mod(G.ocean.y / k, tilePx);
  const c = Math.cos(G.seaAngle), si = Math.sin(G.seaAngle);
  ctx.setTransform(c * m * dpr, si * m * dpr, -si * m * dpr, c * m * dpr, view.x * dpr, view.y * dpr);
  ctx.translate(-ox, -oy);
  const half = Math.hypot(W, H) / 2 / m + tilePx;
  ctx.fillStyle = wavePat;
  ctx.fillRect(ox - half, oy - half, half * 2, half * 2);
}

function draw(now) {
  const view = viewCenter();
  const sc = U * G.zoom;
  const rv = vignetteRadius();
  drawOcean(view);
  if (G.phase !== 'title' && G.phase !== 'story') drawWorld(now, view, sc, rv);
  drawHud(now);

  if (G.titleAlpha > 0) {
    const t = titleSizes(), f = Math.floor(now / ANIM) % 2;
    ctx.globalAlpha = G.titleAlpha;
    drawSpr(spr[f ? 'nome2' : 'nome1'], W / 2, t.nomeY, t.nome, 0);
    drawSpr(spr[f ? 'jogar2' : 'jogar1'], W / 2, H / 2, t.jogar, 0);
    ctx.globalAlpha = 1;
  }
}

function drawWorld(now, view, sc, rv) {
  const frame3 = Math.floor(now / ANIM);
  const toX = x => view.x + (x - G.cam.x) * sc;
  const toY = y => view.y + (y - G.cam.y) * sc;
  const visR = Math.min(rv, Math.hypot(W, H)) / sc;
  const visible = (x, y, r) => Math.hypot(x - G.cam.x, y - G.cam.y) < visR + r;

  // Durante a abertura da vinheta só o mar e o barco aparecem
  if (G.phase !== 'intro') {
  // Borda do mundo
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.strokeStyle = 'rgba(20,50,80,.55)'; ctx.lineWidth = 10 * sc;
  ctx.beginPath(); ctx.arc(toX(0), toY(0), WORLD_R * sc, 0, TAU); ctx.stroke();

  const vang = now * VORTEX_SPIN;
  for (const v of G.vortices) {
    if (visible(v.x, v.y, SIZE.vortex)) drawSpr(spr.vortex, toX(v.x), toY(v.y), SIZE.vortex * sc, vang);
  }

  const allCrew = G.crew.length === HM_TYPES.length;
  const towerImg = spr[Math.floor(now / 0.5) % 2 ? 'torre2' : 'torre1'];
  for (const isl of G.islands) {
    if (!visible(isl.x, isl.y, ISLAND_R + SIZE.dock * 1.2)) continue;
    const x = toX(isl.x), y = toY(isl.y);
    const dOff = (DOCK_START + SIZE.dock / 2) * sc;
    drawSpr(spr.doca, x + dirX(isl.dock) * dOff, y + dirY(isl.dock) * dOff, SIZE.dock * sc, isl.dock + Math.PI);
    drawSpr(spr[isl.img], x, y, SIZE.island * sc, isl.rot);
    if (isl.tower) drawSpr(towerImg, x, y - SIZE.tower * sc * 0.25, SIZE.tower * sc, 0);
    if (isl.hm) drawSpr(spr[isl.hm], x, y, SIZE.char * sc, 0);
    else if (isl.calipso && allCrew) drawSpr(spr.calipso, x, y, SIZE.char * sc, 0);
  }

  const monImg = spr[frame3 % 2 ? 'mosntro2' : 'monstro1'];
  for (const m of G.monsters) {
    if (visible(m.x, m.y, SIZE.monster)) drawSpr(monImg, toX(m.x), toY(m.y), SIZE.monster * sc, 0);
  }
  }

  const b = G.boat;
  if (!(b.inv > 0 && Math.floor(now * 10) % 2)) {
    const bf = [1, 2, 3, 2][frame3 % 4];
    drawSpr(spr['barco' + bf], toX(b.x), toY(b.y), SIZE.boat * sc, b.h);
  }

  for (const f of G.flyers) {
    const k = ease(Math.min(1, f.t));
    const x = f.x + (b.x - f.x) * k, y = f.y + (b.y - f.y) * k;
    drawSpr(spr[f.img], toX(x), toY(y), SIZE.char * sc * (1 - 0.5 * k), 0);
  }

  // Vinheta
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (rv < Math.hypot(W, H)) {
    ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.arc(view.x, view.y, rv, 0, TAU); ctx.fill('evenodd');
    const g = ctx.createRadialGradient(view.x, view.y, rv * 0.82, view.x, view.y, rv);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, '#000');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(view.x, view.y, rv + 1, 0, TAU); ctx.arc(view.x, view.y, rv * 0.82, 0, TAU, true); ctx.fill();
  }

  // Luz das torres (visível na escuridão)
  if (G.lights.length) {
    ctx.lineWidth = Math.max(3, 6 * sc);
    const diag = Math.hypot(W, H);
    for (const l of G.lights) {
      const x = toX(l.isl.x), y = toY(l.isl.y), r = l.r * sc;
      if (Math.abs(Math.hypot(x - view.x, y - view.y) - r) > diag) continue;
      ctx.strokeStyle = l.isl.color;
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke();
    }
  }
}

function drawHud() {
  if (G.barK <= 0) return;
  const top = H - barH * G.barK;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#fff'; ctx.fillRect(0, top, W, H - top);
  ctx.fillStyle = '#000'; ctx.fillRect(0, top - 2, W, 4);
  const wc = wheelCenter();
  drawSpr(spr.leme, wc.x, wc.y, barH * 2, G.wheel);
  if (has('hmapa')) {
    const s = SIZE.hud * U, y = top + barH / 2;
    const x0 = wc.x + barH * 1.1 + s / 2;
    const cal = G.islands.find(i => i.calipso);
    drawSpr(spr.bussola, x0, y, s, Math.atan2(cal.x - G.boat.x, G.boat.y - cal.y));
    drawSpr(spr[G.crew.length + 'hm'], x0 + s * 1.05, y, s, 0);
  }
  const mm = drawMinimap(top);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#666'; ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
  ctx.font = Math.round(16 * Math.max(U, 0.7)) + 'px "Comic Sans MS", cursive';
  ctx.fillText('A / D ou arraste o leme', mm.x - mm.r - 16, H - 10);
}

// Minimapa fixo (norte para cima): só mostra o que foi visto recentemente + ilhas com torre.
function drawMinimap(top) {
  const r = barH * 0.42, x = W - r - barH * 0.12, y = top + barH / 2;
  const k = r / WORLD_R;
  const mx = wx => x + wx * k, my = wy => y + wy * k;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#0b0f1a';
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = SEA_COLOR;
  // Alfa de uma posição = maior "frescor" entre as amostras que a cobrem
  const seenAlpha = (px, py) => {
    let a = 0;
    for (const p of G.trail) {
      if (Math.hypot(px - p.x, py - p.y) < p.r) a = Math.max(a, 1 - (G.t - p.t) / TRAIL_LIFE);
    }
    return a;
  };
  for (const p of G.trail) {
    ctx.globalAlpha = Math.max(0, 1 - (G.t - p.t) / TRAIL_LIFE);
    ctx.beginPath(); ctx.arc(mx(p.x), my(p.y), Math.max(1.5, p.r * k), 0, TAU); ctx.fill();
  }
  ctx.fillStyle = '#9fb4d9';
  for (const v of G.vortices) {
    const a = seenAlpha(v.x, v.y);
    if (a <= 0) continue;
    ctx.globalAlpha = a;
    ctx.beginPath(); ctx.arc(mx(v.x), my(v.y), Math.max(1.5, VORTEX_R * k * 1.5), 0, TAU); ctx.fill();
  }
  const ir = Math.max(2.5, ISLAND_R * k);
  for (const isl of G.islands) {
    const a = isl.tower ? 1 : seenAlpha(isl.x, isl.y);
    if (a <= 0) continue;
    ctx.globalAlpha = a;
    ctx.fillStyle = isl.tower ? isl.color : '#fff';
    ctx.beginPath(); ctx.arc(mx(isl.x), my(isl.y), ir, 0, TAU); ctx.fill();
  }
  ctx.globalAlpha = 1;
  const b = G.boat, bs = Math.max(4, r * 0.08);
  const co = Math.cos(b.h), si = Math.sin(b.h);
  ctx.setTransform(co * dpr, si * dpr, -si * dpr, co * dpr, mx(b.x) * dpr, my(b.y) * dpr);
  ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(0, -bs); ctx.lineTo(bs * 0.6, bs * 0.7); ctx.lineTo(-bs * 0.6, bs * 0.7); ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.restore();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.strokeStyle = '#000'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke();
  return { x, r };
}

function drawLoading() {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = SEA_COLOR; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '28px "Comic Sans MS", cursive';
  ctx.fillText('Carregando... ' + Math.round(loaded / FILES.length * 100) + '%', W / 2, H / 2);
}

// ---------- Loop ----------
let last = 0;
function frame(ts) {
  const now = ts / 1000;
  const dt = Math.min(0.05, now - (last || now));
  last = now;
  if (!ready) drawLoading();
  else { update(dt); draw(now); }
  requestAnimationFrame(frame);
}

layout();
if (location.search.includes('debug')) window.calipso = { get G() { return G; } };
requestAnimationFrame(frame);
loadAll().then(() => {
  ready = true;
  buildCaches();
  newGame();
}).catch(err => {
  console.error(err);
  ready = false;
  loaded = 0;
  setTimeout(() => { alert(err.message + '\nAbra o jogo por um servidor local se o navegador bloquear arquivos.'); }, 0);
});
})();
