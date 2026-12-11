// Renderer Canvas w stylu oficjalnego drzewa PoE2 (pathofexile2.com).
// Optymalizacje wydajności:
//  - viewport culling (rysuje tylko węzły i krawędzie w polu widzenia + margines)
//  - throttled render przez requestAnimationFrame (nie rysuje przy każdym zdarzeniu myszy)
//  - cache zbioru krawędzi alokacji w SkillGraph (przeliczany tylko przy zmianie wyboru)
//  - bez kosztownego shadowBlur
// Pracuje na SkillGraph; nie posiada stanu aplikacji poza transformem widoku.

const ORBIT_SPACING = 150;   // jednostki świata między orbitami
const NODE_RADIUS = {
  normal: 11,
  notable: 18,
  keystone: 26,
  mastery: 20,
  jewel: 18,
  ascendancyStart: 22,
  classStart: 30
};

const NODE_COLOR = {
  normal: '#94a3b8',
  notable: '#fbbf24',
  keystone: '#ef4444',
  mastery: '#38bdf8',
  jewel: '#a855f7',
  ascendancyStart: '#d97706',
  classStart: '#22c55e'
};

const EDGE_COLOR_NORMAL = 'rgba(74, 85, 104, 0.45)';
const EDGE_COLOR_ACTIVE = '#b4f0c7';
const CULL_PAD = 60; // margines culling w jednostkach świata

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

    // render scheduling
    this._rafId = null;
    this._dirty = true;

    this.canvas.addEventListener('mousedown', this.onMouseDown.bind(this));
    window.addEventListener('mousemove', this.onMouseMove.bind(this));
    window.addEventListener('mouseup', this.onMouseUp.bind(this));
    this.canvas.addEventListener('wheel', this.onWheel.bind(this), { passive: false });
  }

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

  fitToBounds(padding = 0.05) {
    const { min_x, min_y, max_x, max_y } = this.graph.snapshot.bounds || {};
    if (min_x == null) return;
    const width = max_x - min_x || 40000;
    const height = max_y - min_y || 40000;
    const cx = (min_x + max_x) / 2;
    const cy = (min_y + max_y) / 2;
    const scaleX = (this.canvas.clientWidth * (1 - padding * 2)) / width;
    const scaleY = (this.canvas.clientHeight * (1 - padding * 2)) / height;
    this.scale = Math.min(scaleX, scaleY, 2);
    this.tx = this.canvas.clientWidth / 2 - cx * this.scale;
    this.ty = this.canvas.clientHeight / 2 - cy * this.scale;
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
    // publiczne draw() zachowane dla zgodności — deleguje do throttled ścieżki
    this.requestDraw();
  }

  _drawImpl() {
    const c = this.ctx;
    const { width, height } = this.canvas;
    c.save();
    c.clearRect(0, 0, width, height);
    c.fillStyle = '#0b0e13';
    c.fillRect(0, 0, width, height);

    c.translate(this.tx, this.ty);
    c.scale(this.scale, this.scale);

    this.drawBackground(c);
    this.drawEdges(c);
    this.drawNodes(c);

    c.restore();
    this.drawLabels();
  }

  // ---- viewport w jednostkach świata (do cullingu) ----
  viewportWorld() {
    const { width, height } = this.canvas;
    const s = this.scale;
    const l = (-this.tx) / s - CULL_PAD;
    const t = (-this.ty) / s - CULL_PAD;
    const r = (width - this.tx) / s + CULL_PAD;
    const b = (height - this.ty) / s + CULL_PAD;
    return { l, t, r, b };
  }

  // ---- zdarzenia ----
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
    this.hoveredKey = this.hitTest(clickX, clickY);
    this.graph.setHover(this.hoveredKey);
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
    const newScale = Math.min(Math.max(this.scale * (1 + delta), 0.05), 40);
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
    const hitRadius = 24; // ekranowe piksele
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

  // ---- rysowanie ----
  drawBackground(c) {
    // czyste ciemne tło — oficjalne drzewo PoE2 nie ma wymyślonych orbit/okręgów na tle;
    // pozycje węzłów same tworzą strukturę, węzły mają swoje ramki.
  }

  drawEdges(c) {
    const activeEdges = this.graph.allocationEdgeSet();
    const selected = this.graph.selected;
    const vw = this.viewportWorld();
    for (const e of this.graph.edges) {
      const a = this.graph.nodes[e.from];
      const b = this.graph.nodes[e.to];
      if (!a || !b) continue;
      // culling krawędzi: oba końce poza viewportem -> pomiń
      if ((a.x < vw.l && b.x < vw.l) || (a.x > vw.r && b.x > vw.r) ||
          (a.y < vw.t && b.y < vw.t) || (a.y > vw.b && b.y > vw.b)) continue;
      const key = e.from < e.to ? e.from + '|' + e.to : e.to + '|' + e.from;
      const active = activeEdges.has(key) ||
        (selected.has(e.from) && selected.has(e.to));
      c.beginPath();
      c.moveTo(a.x, a.y);
      c.lineTo(b.x, b.y);
      c.strokeStyle = active ? EDGE_COLOR_ACTIVE : EDGE_COLOR_NORMAL;
      c.lineWidth = active ? 3 / this.scale : 1.5 / this.scale;
      c.lineCap = 'round';
      c.stroke();
    }
  }

  drawNodes(c) {
    const selected = this.graph.selected;
    const vw = this.viewportWorld();
    for (const node of Object.values(this.graph.nodes)) {
      if (node.x < vw.l || node.x > vw.r || node.y < vw.t || node.y > vw.b) continue;
      const state = selected.has(node.key) ? 'allocated'
        : this.graph.canAllocate(node.key) ? 'canAllocate' : 'unallocated';
      this.drawNode(c, node, state);
    }
  }

  drawNode(c, node, state) {
    const type = node.type || 'normal';
    const r = NODE_RADIUS[type] || NODE_RADIUS.normal;
    const color = NODE_COLOR[type] || NODE_COLOR.normal;
    const allocated = state === 'allocated';
    const canAlloc = state === 'canAllocate';
    const hovered = node.key === this.hoveredKey;
    const focused = node.key === this.focusedKey;
    const drawR = r * (focused ? 1.1 : 1);

    if (hovered || focused) {
      c.beginPath();
      c.arc(node.x, node.y, drawR + 4, 0, Math.PI * 2);
      c.fillStyle = 'rgba(255, 255, 255, 0.10)';
      c.fill();
    }

    c.beginPath();
    c.arc(node.x, node.y, drawR, 0, Math.PI * 2);
    if (allocated) {
      c.fillStyle = color;
      c.globalAlpha = 0.85;
    } else if (canAlloc) {
      c.fillStyle = '#1e293b';
      c.globalAlpha = 0.9;
    } else {
      c.fillStyle = '#0f172a';
      c.globalAlpha = 0.95;
    }
    c.fill();
    c.globalAlpha = 1;

    c.beginPath();
    c.arc(node.x, node.y, drawR, 0, Math.PI * 2);
    if (allocated) {
      c.strokeStyle = '#ffffff';
      c.lineWidth = 2.2 / this.scale;
    } else if (canAlloc) {
      c.strokeStyle = color;
      c.lineWidth = 2 / this.scale;
    } else if (hovered || focused) {
      c.strokeStyle = '#ffffff';
      c.lineWidth = 1.6 / this.scale;
    } else {
      c.strokeStyle = 'rgba(148, 163, 184, 0.45)';
      c.lineWidth = 1.4 / this.scale;
    }
    c.stroke();

    if (allocated) {
      c.fillStyle = '#ffffff';
      if (type === 'jewel') {
        c.beginPath();
        c.moveTo(node.x - drawR * 0.45, node.y);
        c.lineTo(node.x + drawR * 0.45, node.y);
        c.moveTo(node.x, node.y - drawR * 0.45);
        c.lineTo(node.x, node.y + drawR * 0.45);
        c.lineWidth = 1.6 / this.scale;
        c.strokeStyle = '#ffffff';
        c.stroke();
      } else if (type === 'keystone') {
        c.beginPath();
        c.arc(node.x, node.y, drawR * 0.3, 0, Math.PI * 2);
        c.fill();
      } else if (type === 'notable' || type === 'mastery' || type === 'ascendancyStart') {
        c.beginPath();
        c.arc(node.x, node.y, drawR * 0.22, 0, Math.PI * 2);
        c.fill();
      } else {
        c.beginPath();
        c.arc(node.x, node.y, drawR * 0.18, 0, Math.PI * 2);
        c.fill();
      }
    }

    if (node.flags.jewel && !allocated) {
      c.strokeStyle = color;
      c.lineWidth = 1.2 / this.scale;
      c.beginPath();
      c.arc(node.x, node.y, drawR * 0.6, 0, Math.PI * 2);
      c.stroke();
    }
  }

  drawLabels() {
    const c = this.ctx;
    const scale = this.scale;
    c.font = 'bold ' + Math.max(11, 12 / scale) + 'px sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'top';
    const vw = this.viewportWorld();
    const selected = this.graph.selected;
    for (const node of Object.values(this.graph.nodes)) {
      if (node.x < vw.l || node.x > vw.r || node.y < vw.t || node.y > vw.b) continue;
      const show = node.key === this.hoveredKey || node.key === this.focusedKey ||
        selected.has(node.key);
      if (!show) continue;
      const sx = node.x * scale + this.tx;
      const sy = node.y * scale + this.ty;
      const r = (NODE_RADIUS[node.type] || NODE_RADIUS.normal) * scale;
      let label = (node.name || '');
      if (label.length > 40) label = label.slice(0, 40) + '…';
      c.fillStyle = '#e8eaee';
      c.fillText(label, sx, sy + r + 6);
    }
  }

  pointScreen(x, y) {
    const s = this.worldToScreen(x, y);
    return [s.x, s.y];
  }
}

export default Renderer;
