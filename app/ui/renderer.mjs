// Renderer Canvas — czyste renderowanie bez sprite'ów, wyłącznie na podstawie data.json.
// Węzły, ramki, łuki, etykiety i tło rysowane są geometrycznie na canvasie.
//
// Architektura:
//   - Węzły mają STAŁY rozmiar na ekranie (piksele), niezależnie od zoomu canvasa.
//   - Pozycje węzłów są w jednostkach świata (z data.json), transformowane przez
//     canvas translate/scale.
//   - Krawędzie: proste linie lub łuki kołowe (dla tej samej orbity/grupy).
//   - Tło: ciemne z siatką i pierścieniami orbit rysowanymi czysto na canvasie.

const CULL_PAD = 120; // margines culling w jednostkach świata

const BG_COLOR = '#0a0a0f';
const GRID_COLOR = '#1a1f2b';
const EDGE_COLOR_NORMAL = 'rgba(74, 85, 104, 0.35)';
const EDGE_COLOR_ACTIVE = '#b4f0c7';
const EDGE_COLOR_HOVER = '#ffffff';
const ORBIT_COLOR = 'rgba(148, 163, 184, 0.08)';

// Rozmiary węzłów w PIKSELACH EKRANU (stałe, niezależnie od zoomu).
// Hierarchia: normal < notable/mastery/jewel < keystone > ascendancyStart > classStart.
const NODE_RADIUS_PX = {
  normal: 4,
  notable: 8,
  keystone: 13,
  mastery: 8,
  jewel: 8,
  ascendancyStart: 7,
  classStart: 4
};

// Kolory wypełnienia i obramowania per typ węzła.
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

    this._rafId = null;
    this._dirty = true;

    this.canvas.addEventListener('mousedown', this.onMouseDown.bind(this));
    window.addEventListener('mousemove', this.onMouseMove.bind(this));
    window.addEventListener('mouseup', this.onMouseUp.bind(this));
    this.canvas.addEventListener('wheel', this.onWheel.bind(this), { passive: false });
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
      this._rafId = requestAnimationFrame(() => {
        this._rafId = null;
        if (this._dirty) {
          this._drawImpl();
          this._dirty = false;
        }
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
    if (this.hoveredKey !== prev && this.onHoverChange) {
      this.onHoverChange(this.hoveredKey, clickX, clickY);
    }
    this.requestDraw();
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
    this.drawEdges(c);
    this.drawNodes(c);

    c.restore();
    this.drawLabels();
  }

  drawBackground(c) {
    // Ciemne tło z subtelną siatką w world units.
    const vw = this.viewportWorld();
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
  // Promień węzła w world space (zależny od typu i skali canvasa).
  nodeWorldRadius(node) {
    const type = node.type || 'normal';
    const rPx = NODE_RADIUS_PX[type] || NODE_RADIUS_PX.normal;
    return rPx / this.scale;
  }

  drawEdges(c) {
    const activeEdges = this.graph.allocationEdgeSet();
    const selected = this.graph.selected;
    const vw = this.viewportWorld();

    for (const e of this.graph.edges) {
      const a = this.graph.nodes[e.from];
      const b = this.graph.nodes[e.to];
      if (!a || !b) continue;
      // Pomiń krawędzie z/do węzłów syntetycznych (bez rzeczywistych współrzędnych, np. root)
      if (a._synthetic || b._synthetic) continue;
      if ((a.x < vw.l && b.x < vw.l) || (a.x > vw.r && b.x > vw.r) ||
          (a.y < vw.t && b.y < vw.t) || (a.y > vw.b && b.y > vw.b)) continue;

      const key = e.from < e.to ? e.from + '|' + e.to : e.to + '|' + e.from;
      const active = activeEdges.has(key) ||
        (selected.has(e.from) && selected.has(e.to));
      const hovered = this.hoveredKey === e.from || this.hoveredKey === e.to;

      // Oblicz punkty na krawędziach węzłów (nie w centrach), żeby linie "trafiały" w węzły.
      const ra = this.nodeWorldRadius(a);
      const rb = this.nodeWorldRadius(b);
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      let sx = a.x, sy = a.y, ex = b.x, ey = b.y;
      if (dist > 0) {
        const ux = dx / dist;
        const uy = dy / dist;
        sx = a.x + ux * ra;
        sy = a.y + uy * ra;
        ex = b.x - ux * rb;
        ey = b.y - uy * rb;
      }

      c.beginPath();
      c.moveTo(sx, sy);
      c.lineTo(ex, ey);
      c.strokeStyle = active ? EDGE_COLOR_ACTIVE : (hovered ? EDGE_COLOR_HOVER : EDGE_COLOR_NORMAL);
      c.lineWidth = active ? 3 / this.scale : (hovered ? 2 / this.scale : 1.5 / this.scale);
      c.lineCap = 'round';
      c.stroke();
    }
  }

  // Zwraca styl węzła per typ + stan alokacji.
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

    // W world space promień zależy od skali canvasa.
    const rWorld = rPx / this.scale;
    const outerRWorld = (rPx + 6) / this.scale;

    const style = this.nodeStyle(node, state);

    // Poświata pod węzłem (bardziej wyrazista dla keystone/notable).
    const glowSize = type === 'keystone' ? 1.5 : (type === 'notable' ? 1.2 : 1.0);
    if (hovered || focused || allocated) {
      c.beginPath();
      c.arc(node.x, node.y, outerRWorld * glowSize + 4 / this.scale, 0, Math.PI * 2);
      c.fillStyle = style.glow;
      c.fill();
    }

    // Wypełnienie węzła.
    c.beginPath();
    c.arc(node.x, node.y, rWorld, 0, Math.PI * 2);
    c.fillStyle = allocated ? '#1e293b' : style.fill;
    c.fill();

    // Obramowanie.
    c.beginPath();
    c.arc(node.x, node.y, rWorld, 0, Math.PI * 2);
    c.strokeStyle = style.stroke;
    c.lineWidth = (1.5 * style.strokeMod) / this.scale;
    c.stroke();

    // Specjalne znaczniki per typ (w pikselach ekranu).
    c.save();
    c.translate(node.x, node.y);
    c.scale(1 / this.scale, 1 / this.scale);

    if (type === 'keystone') {
      // Krzyż w środku keystone.
      c.strokeStyle = '#ffffff';
      c.lineWidth = 2;
      c.lineCap = 'round';
      const k = rPx * 0.55;
      c.beginPath();
      c.moveTo(-k, 0);
      c.lineTo(k, 0);
      c.moveTo(0, -k);
      c.lineTo(0, k);
      c.stroke();
    } else if (type === 'notable' || type === 'mastery') {
      // Mała kropka w środku.
      c.fillStyle = '#ffffff';
      c.beginPath();
      c.arc(0, 0, rPx * 0.25, 0, Math.PI * 2);
      c.fill();
    } else if (type === 'jewel') {
      // Krzyż dla gniazda klejnotu.
      c.strokeStyle = '#fbbf24';
      c.lineWidth = 1.5;
      const j = rPx * 0.45;
      c.beginPath();
      c.moveTo(-j, 0);
      c.lineTo(j, 0);
      c.moveTo(0, -j);
      c.lineTo(0, j);
      c.stroke();
    } else if (type === 'ascendancyStart') {
      // Mała gwiazda (pięcioramienna).
      c.strokeStyle = '#d946ef';
      c.lineWidth = 1.5;
      const s = rPx * 0.5;
      c.beginPath();
      for (let i = 0; i < 5; i++) {
        const a1 = (i * 2 * Math.PI) / 5 - Math.PI / 2;
        const a2 = ((i + 1) * 2 * Math.PI) / 5 - Math.PI / 2;
        c.moveTo(Math.cos(a1) * s, Math.sin(a1) * s);
        c.lineTo(Math.cos(a2) * s, Math.sin(a2) * s);
      }
      c.stroke();
    } else if (type === 'classStart') {
      // Kwadrat w środku.
      c.strokeStyle = '#64748b';
      c.lineWidth = 1.5;
      const q = rPx * 0.4;
      c.strokeRect(-q, -q, q * 2, q * 2);
    }

    c.restore();
  }

  drawNodes(c) {
    const selected = this.graph.selected;
    const vw = this.viewportWorld();
    for (const node of Object.values(this.graph.nodes)) {
      // Pomiń węzły syntetyczne (bez rzeczywistych współrzędnych w data.json, np. root)
      if (node._synthetic) continue;
      if (node.x < vw.l || node.x > vw.r || node.y < vw.t || node.y > vw.b) continue;
      const state = selected.has(node.key) ? 'allocated'
        : this.graph.canAllocate(node.key) ? 'canAllocate' : 'unallocated';
      this.drawNode(c, node, state);
    }
  }

  drawLabels() {
    const c = this.ctx;
    // Stały rozmiar fontu w PIKSELACH EKRANU.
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
