// Renderer Canvas — prawdziwe sprite'y z assetów + czyste renderowanie geometryczne.
// Węzły, ramki, łuki, etykiety i tło rysowane są na canvasie.
//
// Architektura:
//   - Węzły mają STAŁY rozmiar na ekranie (piksele), niezależnie od zoomu canvasa.
//   - Pozycje węzłów są w jednostkach świata (z data.json), transformowane przez
//     canvas translate/scale.
//   - Krawędzie: proste linie od krawędzi węzła A do krawędzi węzła B.
//   - Tło: ciemne z siatką i pierścieniami orbit rysowanymi czysto na canvasie.
//   - Sprite'y: ikony z skills.webp, ramki z frame.webp, linie z line.webp.

const CULL_PAD = 120; // margines culling w jednostkach świata

const BG_COLOR = '#0a0a0f';
const GRID_COLOR = '#1a1f2b';
const EDGE_COLOR_NORMAL = 'rgba(74, 85, 104, 0.35)';
const EDGE_COLOR_ACTIVE = '#b4f0c7';
const EDGE_COLOR_HOVER = '#ffffff';
const ORBIT_COLOR = 'rgba(148, 163, 184, 0.08)';

// Rozmiary węzłów w PIKSELACH EKRANU (stałe, niezależnie od zoomu).
const NODE_RADIUS_PX = {
  normal: 8,
  notable: 14,
  keystone: 20,
  mastery: 14,
  jewel: 14,
  ascendancyStart: 10,
  classStart: 8
};

// Kolory wypełnienia i obramowania per typ węzła (fallback gdy brak sprite'ów).
const NODE_STYLE = {
  normal: { fill: '#0f172a', stroke: '#64748b', glow: 'rgba(148, 163, 184, 0.10)' },
  notable: { fill: '#1e293b', stroke: '#94a3b8', glow: 'rgba(148, 163, 184, 0.25)' },
  keystone: { fill: '#1e1b4b', stroke: '#a78bfa', glow: 'rgba(168, 139, 250, 0.40)' },
  mastery: { fill: '#14532d', stroke: '#4ade80', glow: 'rgba(74, 222, 128, 0.30)' },
  jewel: { fill: '#4c1d95', stroke: '#8b5cf6', glow: 'rgba(139, 92, 246, 0.25)' },
  ascendancyStart: { fill: '#581c87', stroke: '#d946ef', glow: 'rgba(217, 70, 239, 0.30)' },
  classStart: { fill: '#0f172a', stroke: '#64748b', glow: 'rgba(148, 163, 184, 0.10)' }
};

// Stany alokacji.
const STATE_STYLE = {
  unallocated: { fillMod: 1.0, strokeMod: 0.6 },
  canAllocate: { fillMod: 1.0, strokeMod: 1.0, strokeOverride: '#fbbf24' },
  allocated: { fillMod: 1.0, strokeMod: 1.2, strokeOverride: '#ffffff' }
};

// Grid: co ile jednostek świata rysować linię siatki.
const GRID_STEP = 2000;

// Mapowanie typu węzła na klucz ramki w frame.json.
const FRAME_KEY_MAP = {
  normal: 'frame:PSSkillFrame',
  notable: 'frame:NotableFrameUnallocated',
  keystone: 'frame:KeystoneFrameUnallocated',
  mastery: 'frame:PSSkillFrame',
  jewel: 'frame:JewelFrameUnallocated',
  ascendancyStart: 'frame:AscendancyFrameNormalUnallocated',
  classStart: 'frame:PSSkillFrame'
};

// Ikona z skills.json: prefix + node.icon.
function iconKeyFor(node) {
  const isNotableOrKeystone = node.type === 'notable' || node.type === 'keystone';
  const prefix = isNotableOrKeystone ? 'notableActive:' : 'normalActive:';
  return prefix + (node.icon || '');
}

// Promień ikony wewnątrz ramki (ułamek FRAME_RADIUS_PX).
const ICON_RADIUS_FACTOR = {
  normal: 0.55,
  notable: 0.50,
  keystone: 0.45,
  mastery: 0.50,
  jewel: 0.50,
  ascendancyStart: 0.60,
  classStart: 0.55
};

// Orbit index -> klucz w line.json.
const ORBIT_FRAME_KEYS = {
  0: 'line:Orbit1Normal',
  1: 'line:Orbit2Normal',
  2: 'line:Orbit3Normal',
  3: 'line:Orbit4Normal',
  4: 'line:Orbit5Normal',
  5: 'line:Orbit6Normal',
  6: 'line:Orbit7Normal',
  7: 'line:Orbit8Normal',
  8: 'line:Orbit9Normal'
};

export class Renderer {
  constructor(canvas, graph) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.graph = graph;

    this.scale = 1;
    this.tx = 0;
    this.ty = 0;

    this.isDragging = false;
    this.dragStart = { x: 0, y: 0, tx: 0, ty: 0 };

    this.hoveredKey = null;
    this.focusedKey = null;
    this.lastMouseScreen = null;
    this._lastHoverTime = 0;
    this.onHoverChange = null;

    // Zasoby graficzne.
      this.images = {};      // nazwa pliku -> HTMLImageElement
      this.skillFrames = {}; // klucz skills.json -> {x,y,w,h}
      this.frameFrames = {}; // klucz frame.json -> {x,y,w,h}
      this.lineFrames = {};  // klucz line.json -> {x,y,w,h}
      this.backgroundImg = null; // aktualne tło klasy
      this.backgroundClass = null; // nazwa klasy (np. 'duelist')
      this.backgroundOffscreen = null; // offscreen canvas dla tła
      this._lastDrawTime = 0;

    this._rafId = null;
    this._dirty = true;

    this.canvas.addEventListener('mousedown', this.onMouseDown.bind(this));
    window.addEventListener('mousemove', this.onMouseMove.bind(this));
    window.addEventListener('mouseup', this.onMouseUp.bind(this));
    this.canvas.addEventListener('wheel', this.onWheel.bind(this), { passive: false });
  }

  // ---- ładowanie zasobów ---------------------------------------------------
  setAssets(assets) {
    this.images = assets;
    this._dirty = true;
    this.requestDraw();
  }

  setSpriteData(skillsData, frameData, lineData) {
    this.skillFrames = skillsData || {};
    this.frameFrames = frameData || {};
    this.lineFrames = lineData || {};
    this._dirty = true;
    this.requestDraw();
  }

  setBackgroundClass(className) {
    if (this.backgroundClass === className) return;
    this.backgroundClass = className;
    this.backgroundImg = null;
    this.backgroundOffscreen = null;
    if (!className) {
      this._dirty = true;
      this.requestDraw();
      return;
    }
    const img = new Image();
    img.src = `../assets/background-${className}.webp`;
    img.onload = () => {
      this.backgroundImg = img;
      // Stwórz offscreen canvas z tłem klasy.
      const os = document.createElement('canvas');
      os.width = img.naturalWidth;
      os.height = img.naturalHeight;
      const osCtx = os.getContext('2d');
      osCtx.drawImage(img, 0, 0);
      this.backgroundOffscreen = os;
      this._dirty = true;
      this.requestDraw();
    };
    img.onerror = () => {
      console.warn(`Nie można załadować tła klasy: background-${className}.webp`);
      this.backgroundImg = null;
      this.backgroundOffscreen = null;
      this._dirty = true;
      this.requestDraw();
    };
  }

  // ---- transformacja -------------------------------------------------------
  screenToWorld(sx, sy) {
    return { x: (sx - this.tx) / this.scale, y: (sy - this.ty) / this.scale };
  }

  worldToScreen(wx, wy) {
    return { x: wx * this.scale + this.tx, y: wy * this.scale + this.ty };
  }

  clientToWorld(e) {
    const rect = this.canvas.getBoundingClientRect();
    return this.screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
  }

  fitToBounds(padding = 0.08) {
    const { min_x, min_y, max_x, max_y } = this.graph.snapshot.bounds || {};
    if (min_x == null) return;
    const width = max_x - min_x || 40000;
    const height = max_y - min_y || 40000;
    const cx = (min_x + max_x) / 2;
    const cy = (min_y + max_y) / 2;
    const scaleX = (this.canvas.clientWidth * (1 - padding * 2)) / width;
    const scaleY = (this.canvas.clientHeight * (1 - padding * 2)) / height;
    this.scale = Math.min(scaleX, scaleY, 1);
    this.tx = this.canvas.clientWidth / 2 - cx * this.scale;
    this.ty = this.canvas.clientHeight / 2 - cy * this.scale;
    this.requestDraw();
  }

  centerOnNode(key) {
    const node = this.graph.nodes[key];
    if (!node) return;
    this.tx = this.canvas.clientWidth / 2 - node.x * this.scale;
    this.ty = this.canvas.clientHeight / 2 - node.y * this.scale;
    this.requestDraw();
  }

  resetView() {
    this.scale = 1;
    this.tx = 0;
    this.ty = 0;
    this.requestDraw();
  }

  setSize(width, height) {
    this.canvas.width = width;
    this.canvas.height = height;
    this.requestDraw();
  }

  requestDraw() {
    this._dirty = true;
    if (this._rafId === null) {
      const now = performance.now();
      const elapsed = now - this._lastDrawTime;
      // Maksymalnie ~30 FPS (33ms) gdy nie ma aktywnego przeciągania.
      if (elapsed < 33 && !this.isDragging) {
        this._rafId = setTimeout(() => {
          this._rafId = null;
          this._drawImpl();
          this._lastDrawTime = performance.now();
          this._dirty = false;
        }, 33 - elapsed);
        return;
      }
      this._rafId = requestAnimationFrame(() => {
        this._rafId = null;
        this._drawImpl();
        this._lastDrawTime = performance.now();
        this._dirty = false;
      });
    }
  }

  draw() {
    this.requestDraw();
  }

  // ---- viewport ------------------------------------------------------------
  viewportWorld() {
    const { width, height } = this.canvas;
    const s = this.scale;
    return {
      l: (-this.tx) / s - CULL_PAD,
      t: (-this.ty) / s - CULL_PAD,
      r: (width - this.tx) / s + CULL_PAD,
      b: (height - this.ty) / s + CULL_PAD
    };
  }

  // ---- zdarzenia -----------------------------------------------------------
  onMouseDown(e) {
    if (e.button !== 0) return;
    const world = this.clientToWorld(e);
    this.isDragging = true;
    this.dragStart = { x: world.x, y: world.y, tx: this.tx, ty: this.ty };
  }

  onMouseMove(e) {
    const world = this.clientToWorld(e);
    if (this.isDragging) {
      const dx = (world.x - this.dragStart.x) * this.scale;
      const dy = (world.y - this.dragStart.y) * this.scale;
      this.tx = this.dragStart.tx + dx;
      this.ty = this.dragStart.ty + dy;
      this.requestDraw();
      return;
    }
    const rect = this.canvas.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;
    this.lastMouseScreen = { x: clickX, y: clickY };
    const now = performance.now();
    if (now - this._lastHoverTime < 40) {
      if (this.onHoverChange && this.lastMouseScreen) {
        this.onHoverChange(this.hoveredKey, clickX, clickY);
      }
      return;
    }
    this._lastHoverTime = now;
    const prev = this.hoveredKey;
    this.hoveredKey = this.hitTest(clickX, clickY);
    this.graph.setHover(this.hoveredKey);
    if (this.hoveredKey !== prev) {
      if (this.onHoverChange) this.onHoverChange(this.hoveredKey, clickX, clickY);
      this.requestDraw();
    }
  }

  onMouseUp(e) {
    if (e.button !== 0) return;
    this.isDragging = false;
    const world = this.clientToWorld(e);
    const dx = world.x - this.dragStart.x;
    const dy = world.y - this.dragStart.y;
    if (Math.hypot(dx, dy) < 0.02) {
      const rect = this.canvas.getBoundingClientRect();
      const hit = this.hitTest(e.clientX - rect.left, e.clientY - rect.top);
      if (hit) {
        this.graph.toggle(hit);
        this.graph.selectionChanged();
        this.onSelectionChange && this.onSelectionChange();
      }
    }
    this.requestDraw();
  }

  onWheel(e) {
    e.preventDefault();
    const rect = this.canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const worldBefore = this.screenToWorld(mx, my);
    const delta = -e.deltaY * 0.001;
    const newScale = Math.min(Math.max(this.scale * (1 + delta), 0.02), 2);
    this.scale = newScale;
    const worldAfter = this.screenToWorld(mx, my);
    this.tx += (worldBefore.x - worldAfter.x) * this.scale;
    this.ty += (worldBefore.y - worldAfter.y) * this.scale;
    this.requestDraw();
  }

  getHoveredKey() {
    return this.hoveredKey;
  }

  hitTest(clickX, clickY) {
    const hitRadius = 30;
    let best = null;
    let bestDist = hitRadius;
    const vw = this.viewportWorld();
    for (const n of Object.values(this.graph.nodes)) {
      if (n.x < vw.l || n.x > vw.r || n.y < vw.t || n.y > vw.b) continue;
      const s = this.worldToScreen(n.x, n.y);
      const d = Math.hypot(s.x - clickX, s.y - clickY);
      if (d < bestDist) {
        bestDist = d;
        best = n.key;
      }
    }
    return best;
  }

  // ---- rysowanie -----------------------------------------------------------
  _drawImpl() {
    const c = this.ctx;
    const { width, height } = this.canvas;
    c.save();
    c.clearRect(0, 0, width, height);
    c.fillStyle = BG_COLOR;
    c.fillRect(0, 0, width, height);

    c.translate(this.tx, this.ty);
    c.scale(this.scale, this.scale);

    this.drawBackground(c);
    this.drawOrbits(c);
    this.drawEdges(c);
    this.drawNodes(c);

    c.restore();
    this.drawLabels();
  }

  drawBackground(c) {
    const vw = this.viewportWorld();

    // Jeśli jest załadowane tło klasy, rysuj je jako tło canvasa (z offscreen cache).
    if (this.backgroundOffscreen) {
      c.save();
      c.drawImage(
        this.backgroundOffscreen,
        vw.l, vw.t,
        vw.r - vw.l, vw.b - vw.t
      );
      c.restore();
    } else {
      // Domyślne ciemne tło.
      c.save();
      c.fillStyle = BG_COLOR;
      c.fillRect(0, 0, vw.r - vw.l, vw.b - vw.t);
      c.restore();
    }

    // Subtelna siatka na wierzchu tła.
    c.save();
    c.strokeStyle = GRID_COLOR;
    c.lineWidth = 1 / this.scale;
    c.globalAlpha = 0.3;

    const startX = Math.floor(vw.l / GRID_STEP) * GRID_STEP;
    const endX = Math.ceil(vw.r / GRID_STEP) * GRID_STEP;
    const startY = Math.floor(vw.t / GRID_STEP) * GRID_STEP;
    const endY = Math.ceil(vw.b / GRID_STEP) * GRID_STEP;

    for (let x = startX; x <= endX; x += GRID_STEP) {
      c.beginPath();
      c.moveTo(x, startY);
      c.lineTo(x, endY);
      c.stroke();
    }
    for (let y = startY; y <= endY; y += GRID_STEP) {
      c.beginPath();
      c.moveTo(startX, y);
      c.lineTo(endX, y);
      c.stroke();
    }
    c.restore();
  }

  // Pierścienie orbit — czyste koła na canvasie wokół centroidu grupy.
  drawOrbits(c) {
    const groups = this.graph.snapshot.groups || {};
    const lineImg = this.images.line;
    const vw = this.viewportWorld();

    for (const groupId of Object.keys(groups)) {
      const g = groups[groupId];
      if (!g || g.x == null || g.y == null) continue;
      if (g.x < vw.l - 10000 || g.x > vw.r + 10000 ||
          g.y < vw.t - 10000 || g.y > vw.b + 10000) continue;

      const orbits = g.orbits || [];
      if (!orbits.length) continue;

      const groupNodes = (g.nodes || []).map(k => this.graph.nodes[k]).filter(Boolean);
      if (!groupNodes.length) continue;

      let maxR = 0;
      for (const n of groupNodes) {
        const d = Math.hypot(n.x - g.x, n.y - g.y);
        if (d > maxR) maxR = d;
      }
      if (maxR <= 0) continue;

      c.save();
      c.strokeStyle = ORBIT_COLOR;
      c.lineWidth = 1.5 / this.scale;
      c.globalAlpha = 0.6;
      c.beginPath();
      c.arc(g.x, g.y, maxR * 1.05, 0, Math.PI * 2);
      c.stroke();
      c.restore();
    }
  }

  drawEdges(c) {
    const activeEdges = this.graph.allocationEdgeSet();
    const selected = this.graph.selected;
    const vw = this.viewportWorld();
    const lineImg = this.images.line;
    const lineNormal = this.lineFrames['line:LineConnectorNormal'];
    const lineActive = this.lineFrames['line:LineConnectorActive'];
    const lineIntermediate = this.lineFrames['line:LineConnectorIntermediate'];

    // Grupuj krawędzie po typie dla batchowania.
    const normalEdges = [];
    const activeEdgesList = [];
    const hoveredEdges = [];
    const spriteEdges = [];

    for (const e of this.graph.edges) {
      const a = this.graph.nodes[e.from];
      const b = this.graph.nodes[e.to];
      if (!a || !b) continue;
      if (a._synthetic || b._synthetic) continue;
      if ((a.x < vw.l && b.x < vw.l) || (a.x > vw.r && b.x > vw.r) ||
          (a.y < vw.t && b.y < vw.t) || (a.y > vw.b && b.y > vw.b)) continue;

      const key = e.from < e.to ? e.from + '|' + e.to : e.to + '|' + e.from;
      const active = activeEdges.has(key) ||
        (selected.has(e.from) && selected.has(e.to));
      const hovered = this.hoveredKey === e.from || this.hoveredKey === e.to;

      // Oblicz punkty na krawędziach węzłów.
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= 0) continue;
      const ra = this.nodeWorldRadius(a);
      const rb = this.nodeWorldRadius(b);
      const sx = a.x + (dx / dist) * ra;
      const sy = a.y + (dy / dist) * ra;
      const ex = b.x - (dx / dist) * rb;
      const ey = b.y - (dy / dist) * rb;
      const lineDist = Math.hypot(ex - sx, ey - sy);

      const entry = { sx, sy, ex, ey, lineDist, angle: Math.atan2(dy, dx) };

      if (active && lineActive) {
        spriteEdges.push({ ...entry, frame: lineActive });
      } else if (hovered && lineActive) {
        spriteEdges.push({ ...entry, frame: lineActive });
      } else if (!active && !hovered && lineIntermediate) {
        spriteEdges.push({ ...entry, frame: lineIntermediate });
      } else {
        // Prosta linia - batchuj po typie.
        if (active) activeEdgesList.push(entry);
        else if (hovered) hoveredEdges.push(entry);
        else normalEdges.push(entry);
      }
    }

    // Rysuj proste linie batchowo (jedna ścieżka per typ).
    c.lineCap = 'round';

    if (normalEdges.length > 0) {
      c.beginPath();
      c.strokeStyle = EDGE_COLOR_NORMAL;
      c.lineWidth = 1.5 / this.scale;
      for (const e of normalEdges) {
        c.moveTo(e.sx, e.sy);
        c.lineTo(e.ex, e.ey);
      }
      c.stroke();
    }

    if (hoveredEdges.length > 0) {
      c.beginPath();
      c.strokeStyle = EDGE_COLOR_HOVER;
      c.lineWidth = 2 / this.scale;
      for (const e of hoveredEdges) {
        c.moveTo(e.sx, e.sy);
        c.lineTo(e.ex, e.ey);
      }
      c.stroke();
    }

    if (activeEdgesList.length > 0) {
      c.beginPath();
      c.strokeStyle = EDGE_COLOR_ACTIVE;
      c.lineWidth = 3 / this.scale;
      for (const e of activeEdgesList) {
        c.moveTo(e.sx, e.sy);
        c.lineTo(e.ex, e.ey);
      }
      c.stroke();
    }

    // Rysuj sprite'owe linie (potrzebują obrotu, więc osobno).
    if (lineImg) {
      for (const e of spriteEdges) {
        c.save();
        c.translate(e.sx, e.sy);
        c.rotate(e.angle);
        const fw = e.frame.w;
        const fh = e.frame.h;
        const drawW = e.lineDist;
        const drawH = (fh / 51) * (2 * (NODE_RADIUS_PX.normal || 8)) / this.scale;
        c.drawImage(
          lineImg,
          e.frame.x, e.frame.y, fw, fh,
          0, -drawH / 2, drawW, drawH
        );
        c.restore();
      }
    }
  }

  // Promień węzła w world space.
  nodeWorldRadius(node) {
    const type = node.type || 'normal';
    const rPx = NODE_RADIUS_PX[type] || NODE_RADIUS_PX.normal;
    return rPx / this.scale;
  }

  // Zwraca styl węzła per typ + stan alokacji (fallback gdy brak sprite'ów).
  nodeStyle(node, state) {
    const type = node.type || 'normal';
    const base = NODE_STYLE[type] || NODE_STYLE.normal;
    const st = STATE_STYLE[state] || STATE_STYLE.unallocated;
    return {
      fill: base.fill,
      stroke: st.strokeOverride || base.stroke,
      glow: base.glow,
      strokeMod: st.strokeMod
    };
  }

  drawNode(c, node, state) {
    const type = node.type || 'normal';
    const rPx = NODE_RADIUS_PX[type] || NODE_RADIUS_PX.normal;
    const allocated = state === 'allocated';
    const canAlloc = state === 'canAllocate';
    const hovered = node.key === this.hoveredKey;
    const focused = node.key === this.focusedKey;

    // W world space promień zależy od skali canvasa (dla fallbacks i kolizji).
    const rWorld = rPx / this.scale;
    const outerRWorld = (rPx + 6) / this.scale;

    const style = this.nodeStyle(node, state);

    // Poświata pod węzłem.
    const glowSize = type === 'keystone' ? 1.5 : (type === 'notable' ? 1.2 : 1.0);
    if (hovered || focused || allocated) {
      c.beginPath();
      c.arc(node.x, node.y, outerRWorld * glowSize + 4 / this.scale, 0, Math.PI * 2);
      c.fillStyle = style.glow;
      c.fill();
    }

    // Ramka węzła z frame.webp – stały rozmiar EKRANOWY (nie world units).
    const frameKey = FRAME_KEY_MAP[type];
    const frame = this.frameFrames[frameKey];
    const img = this.images.frame;
    if (img && frame) {
      const fw = frame.w;
      const fh = frame.h;
      const MAX_SRC = 200;
      if (fw > 0 && fh > 0 && fw <= MAX_SRC && fh <= MAX_SRC &&
          Number.isFinite(fw) && Number.isFinite(fh)) {
        // Stały rozmiar ekranowy: 2*rPx pikseli, przeliczone na world units.
        const drawW = (2 * rPx) / this.scale * (fw / 51);
        const drawH = (2 * rPx) / this.scale * (fh / 51);
        const MAX_DEST = 200;
        if (drawW <= MAX_DEST && drawH <= MAX_DEST &&
            Number.isFinite(drawW) && Number.isFinite(drawH)) {
          c.drawImage(
            img,
            frame.x, frame.y, fw, fh,
            node.x - drawW / 2, node.y - drawH / 2, drawW, drawH
          );
        } else {
          this.drawFallbackNode(c, node, rWorld, allocated, canAlloc, style);
        }
      } else {
        this.drawFallbackNode(c, node, rWorld, allocated, canAlloc, style);
      }
    } else {
      this.drawFallbackNode(c, node, rWorld, allocated, canAlloc, style);
    }

    // Ikona węzła ze skills.webp – stały rozmiar ekranowy.
    const skill = this.getSkillFrame(node);
    const skillImg = this.images.skills;
    if (skillImg && skill) {
      const iconW = skill.w;
      const iconH = skill.h;
      const MAX_ICON_SRC = 100;
      if (iconW > 0 && iconH > 0 && iconW <= MAX_ICON_SRC && iconH <= MAX_ICON_SRC &&
          Number.isFinite(iconW) && Number.isFinite(iconH)) {
        const iconFactor = ICON_RADIUS_FACTOR[type] || ICON_RADIUS_FACTOR.normal;
        const iconDrawW = (2 * rPx * iconFactor) / this.scale * (iconW / 34);
        const iconDrawH = (2 * rPx * iconFactor) / this.scale * (iconH / 34);
        const MAX_ICON_DEST = 100;
        if (iconDrawW <= MAX_ICON_DEST && iconDrawH <= MAX_ICON_DEST &&
            Number.isFinite(iconDrawW) && Number.isFinite(iconDrawH)) {
          c.drawImage(
            skillImg,
            skill.x, skill.y, iconW, iconH,
            node.x - iconDrawW / 2, node.y - iconDrawH / 2, iconDrawW, iconDrawH
          );
        }
      }
    }

    // Gniazdo klejnotu (dodatkowy krzyż) dla niewykorzystanych jewel socket.
    if (node.flags.jewel && !allocated) {
      c.strokeStyle = '#fbbf24';
      c.lineWidth = 1.5 / this.scale;
      c.beginPath();
      c.moveTo(node.x - rWorld * 0.45, node.y);
      c.lineTo(node.x + rWorld * 0.45, node.y);
      c.moveTo(node.x, node.y - rWorld * 0.45);
      c.lineTo(node.x, node.y + rWorld * 0.45);
      c.stroke();
    }
  }

  getSkillFrame(node) {
    const key = iconKeyFor(node);
    return this.skillFrames[key] || null;
  }

  drawFallbackNode(c, node, rWorld, allocated, canAlloc, style) {
    c.beginPath();
    c.arc(node.x, node.y, rWorld, 0, Math.PI * 2);
    c.fillStyle = allocated ? '#1e293b' : style.fill;
    c.fill();
    c.beginPath();
    c.arc(node.x, node.y, rWorld, 0, Math.PI * 2);
    c.strokeStyle = style.stroke;
    c.lineWidth = (1.5 * style.strokeMod) / this.scale;
    c.stroke();
  }

  drawNodes(c) {
    const selected = this.graph.selected;
    const vw = this.viewportWorld();
    for (const node of Object.values(this.graph.nodes)) {
      if (node._synthetic) continue;
      if (node.x < vw.l || node.x > vw.r || node.y < vw.t || node.y > vw.b) continue;
      const state = selected.has(node.key) ? 'allocated'
        : this.graph.canAllocate(node.key) ? 'canAllocate' : 'unallocated';
      this.drawNode(c, node, state);
    }
  }

  drawLabels() {
    const c = this.ctx;
    c.font = 'bold 11px sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'top';
    const vw = this.viewportWorld();
    const selected = this.graph.selected;
    for (const node of Object.values(this.graph.nodes)) {
      if (node.x < vw.l || node.x > vw.r || node.y < vw.t || node.y > vw.b) continue;
      const show = node.key === this.hoveredKey || node.key === this.focusedKey ||
        selected.has(node.key) ||
        (node.type === 'keystone' && this.scale > 0.5);
      if (!show) continue;
      const sx = node.x * this.scale + this.tx;
      const sy = node.y * this.scale + this.ty;
      const r = (NODE_RADIUS_PX[node.type] || NODE_RADIUS_PX.normal);
      let label = (node.name || '');
      if (label.length > 45) label = label.slice(0, 45) + '…';
      c.fillStyle = '#e8eaee';
      c.fillText(label, sx, sy + r + 8);
    }
  }

  pointScreen(x, y) {
    const s = this.worldToScreen(x, y);
    return [s.x, s.y];
  }
}

export default Renderer;
