// Renderer Canvas w stylu oficjalnego drzewa PoE2 (pathofexile2.com).
// Używa prawdziwych sprite'ów z arkuszy (skills.webp, frame.webp, line.webp, group-background.webp)
// na podstawie współrzędnych z grindinggear/poe2-skilltree-export/assets/*.json.
//
// Pracuje na SkillGraph; nie posiada stanu aplikacji poza transformem widoku.

const CULL_PAD = 120; // margines culling w jednostkach świata

// Rozmiary ramki węzła w PIKSELACH EKRANU (niezależnie od zoomu canvasa).
// Wymiary bazowane na frame.webp: PSSkillFrame 51x51, NotableFrame 76x76,
// KeystoneFrame 109x111, JewelFrame 76x76, AscendancyFrameNormal 80x80,
// AscendancyStartNode 45x45.
//
// W data.json współrzędne są w jednostkach świata (±22000 bounds).
// Przy fitToBounds skala wynosi ok. 0.013–0.023, więc węzły oddalone o 300–900
// units świata są na ekranie w odległości 4–20 pikseli. Promienie muszą być
// znacznie mniejsze niż ten dystans, inaczej węzły nachodzą na siebie jak bąble.
// Oficjalne drzewo PoE2 używa małych kółek (normal ~6-8px, notable ~12px, keystone ~18px).
const FRAME_RADIUS_PX = {
  normal: 5,        // ~10 px średnica (PSSkillFrame 51)
  notable: 9,       // ~18 px (NotableFrame 76)
  keystone: 14,     // ~28 px (KeystoneFrame 109)
  mastery: 9,       // tak jak notable
  jewel: 9,         // ~18 px (JewelFrame 76)
  ascendancyStart: 6, // ~12 px (AscendancyStartNode 45)
  classStart: 5     // tak jak normal
};

const BG_COLOR = '#0a0a0f';
const EDGE_COLOR_NORMAL = 'rgba(74, 85, 104, 0.35)';
const EDGE_COLOR_ACTIVE = '#b4f0c7';
const EDGE_COLOR_HOVER = '#ffffff';
const ORBIT_COLOR = 'rgba(148, 163, 184, 0.12)';

// Mapa kluczy ramek z frame.webp na podstawie typu i stanu alokacji.
const FRAME_KEYS = {
  normal: { unallocated: 'frame:PSSkillFrame', canAllocate: 'frame:PSSkillFrame', allocated: 'frame:PSSkillFrame' },
  notable: {
    unallocated: 'frame:NotableFrameUnallocated',
    canAllocate: 'frame:NotableFrameCanAllocate',
    allocated: 'frame:NotableFrameAllocated'
  },
  keystone: {
    unallocated: 'frame:KeystoneFrameUnallocated',
    canAllocate: 'frame:KeystoneFrameCanAllocate',
    allocated: 'frame:KeystoneFrameAllocated'
  },
  mastery: {
    unallocated: 'frame:PSSkillFrame',
    canAllocate: 'frame:PSSkillFrame',
    allocated: 'frame:PSSkillFrame'
  },
  jewel: {
    unallocated: 'frame:JewelFrameUnallocated',
    canAllocate: 'frame:JewelFrameCanAllocate',
    allocated: 'frame:JewelFrameAllocated'
  },
  ascendancyStart: {
    unallocated: 'frame:AscendancyFrameNormalUnallocated',
    canAllocate: 'frame:AscendancyFrameNormalCanAllocate',
    allocated: 'frame:AscendancyFrameNormalAllocated'
  },
  classStart: {
    unallocated: 'frame:PSSkillFrame',
    canAllocate: 'frame:PSSkillFrame',
    allocated: 'frame:PSSkillFrame'
  }
};

// Ikona węzła z skills.webp: normalActive / notableActive + ścieżka z node.icon.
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

// Orbit index -> klucz w line.json (Orbit1Normal ... Orbit9Normal)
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

    // Zasoby graficzne (ładowane przez setAssets)
    this.images = {};      // nazwa pliku -> HTMLImageElement
    this.skillFrames = {}; // klucz skills.json -> {x,y,w,h}
    this.frameFrames = {}; // klucz frame.json -> {x,y,w,h}
    this.lineFrames = {};  // klucz line.json -> {x,y,w,h}

    this._rafId = null;
    this._dirty = true;

    this.canvas.addEventListener('mousedown', this.onMouseDown.bind(this));
    window.addEventListener('mousemove', this.onMouseMove.bind(this));
    window.addEventListener('mouseup', this.onMouseUp.bind(this));
    this.canvas.addEventListener('wheel', this.onWheel.bind(this), { passive: false });
  }

  // ---- ładowanie zasobów ---------------------------------------------------
  setAssets(assets) {
    // assets: { skills: HTMLImageElement, frame: HTMLImageElement, line: HTMLImageElement, groupBg: HTMLImageElement }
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
    this.scale = Math.min(scaleX, scaleY, 1); // nigdy nie powiększaj powyżej 1:1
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

  centerOnNode(key) {
    const node = this.graph.nodes[key];
    if (!node) return;
    this.tx = this.canvas.clientWidth / 2 - node.x * this.scale;
    this.ty = this.canvas.clientHeight / 2 - node.y * this.scale;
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
    const hitRadius = 30; // ekranowe piksele (większe, bo węzły mają ramki)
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
    c.fillStyle = '#0b0e13';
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
    // Głębokie ciemne tło — oficjalne drzewo PoE2.
    // Nie ma siatki; struktura tworzą pozycje węzłów i orbity.
  }

  // Rysuje pierścienie orbit dla grup, które mają zdefiniowane orbity.
  drawOrbits(c) {
    const groups = this.graph.snapshot.groups || {};
    const lineImg = this.images.line;
    const vw = this.viewportWorld();

    for (const groupId of Object.keys(groups)) {
      const g = groups[groupId];
      if (!g || g.x == null || g.y == null) continue;
      // Szybki test czy grupa jest w pobliżu viewportu (z dużym marginesem)
      if (g.x < vw.l - 8000 || g.x > vw.r + 8000 ||
          g.y < vw.t - 8000 || g.y > vw.b + 8000) continue;

      const orbits = g.orbits || [];
      for (const orbitIdx of orbits) {
        const frameKey = ORBIT_FRAME_KEYS[orbitIdx];
        const frame = this.lineFrames[frameKey];
        if (!lineImg || !frame) continue;

        // Rozmiar pierścienia z line.json (w pikselach arkusza).
        // Przeliczamy na world units: 1 piksel arkusza ≈ 1 unit świata.
        const ringDia = Math.max(frame.w, frame.h);
        const ringR = ringDia / 2;

        c.save();
        c.globalAlpha = 0.10;
        c.drawImage(
          lineImg,
          frame.x, frame.y, frame.w, frame.h,
          g.x - ringR, g.y - ringR, ringDia, ringDia
        );
        c.restore();
      }
    }
  }

  drawEdges(c) {
    const activeEdges = this.graph.allocationEdgeSet();
    const selected = this.graph.selected;
    const vw = this.viewportWorld();
    for (const e of this.graph.edges) {
      const a = this.graph.nodes[e.from];
      const b = this.graph.nodes[e.to];
      if (!a || !b) continue;
      if ((a.x < vw.l && b.x < vw.l) || (a.x > vw.r && b.x > vw.r) ||
          (a.y < vw.t && b.y < vw.t) || (a.y > vw.b && b.y > vw.b)) continue;
      const key = e.from < e.to ? e.from + '|' + e.to : e.to + '|' + e.from;
      const active = activeEdges.has(key) ||
        (selected.has(e.from) && selected.has(e.to));
      const hovered = this.hoveredKey === e.from || this.hoveredKey === e.to;

      c.beginPath();
      c.moveTo(a.x, a.y);
      c.lineTo(b.x, b.y);
      c.strokeStyle = active ? EDGE_COLOR_ACTIVE : (hovered ? EDGE_COLOR_HOVER : EDGE_COLOR_NORMAL);
      c.lineWidth = active ? 3 / this.scale : (hovered ? 2 / this.scale : 1.5 / this.scale);
      c.lineCap = 'round';
      c.stroke();
    }
  }

  // Pobiera klatkę ze sprite arkusza skills.webp dla ikony węzła.
  getSkillFrame(node) {
    const key = iconKeyFor(node);
    return this.skillFrames[key] || null;
  }

  // Pobiera klatkę z frame.webp.
  getFrameKey(node, state) {
    const t = node.type || 'normal';
    const map = FRAME_KEYS[t] || FRAME_KEYS.normal;
    return map[state] || map.unallocated || map.canAllocate || map.allocated;
  }

  drawNode(c, node, state) {
    const type = node.type || 'normal';
    const rPx = FRAME_RADIUS_PX[type] || FRAME_RADIUS_PX.normal;
    const allocated = state === 'allocated';
    const canAlloc = state === 'canAllocate';
    const hovered = node.key === this.hoveredKey;
    const focused = node.key === this.focusedKey;

    // W world space promień zależy od skali canvasa, aby węzeł miał stały rozmiar ekranowy.
    const rWorld = rPx / this.scale;
    const outerRWorld = (rPx + 6) / this.scale;

    // Tło / podświetlenie przy hoverze
    if (hovered || focused) {
      c.beginPath();
      c.arc(node.x, node.y, outerRWorld + 4 / this.scale, 0, Math.PI * 2);
      c.fillStyle = 'rgba(255, 255, 255, 0.10)';
      c.fill();
    }

    // Ramka węzła z frame.webp — z walidacją rozmiaru wycinka i docelowego.
    const frameKey = this.getFrameKey(node, state);
    const frame = this.frameFrames[frameKey];
    const img = this.images.frame;
    if (img && frame) {
      const fw = frame.w;
      const fh = frame.h;
      // Bezwzględny filtr bezpieczeństwa: odrzuć wycinki większe niż 200px źródłowe
      // lub jeśli wymiary są nieprawidłowe (0, ujemne, nie-liczba).
      const MAX_SRC = 200;
      if (fw > 0 && fh > 0 && fw <= MAX_SRC && fh <= MAX_SRC &&
          Number.isFinite(fw) && Number.isFinite(fh)) {
        // Dest size w world units, tak aby na ekranie było 2*rPx pikseli.
        // Odniesienie do PSSkillFrame 51px jako bazy "normal".
        const drawW = (fw / 51) * (2 * rPx) / this.scale;
        const drawH = (fh / 51) * (2 * rPx) / this.scale;
        // Filtr docelowego rozmiaru: nie rysuj jeśli węzeł byłby większy niż 200 world units
        // (chroni przed gigantycznymi artefaktami przy bardzo małym scale).
        const MAX_DEST = 200;
        if (drawW <= MAX_DEST && drawH <= MAX_DEST &&
            Number.isFinite(drawW) && Number.isFinite(drawH)) {
          c.drawImage(
            img,
            frame.x, frame.y, fw, fh,
            node.x - drawW / 2, node.y - drawH / 2, drawW, drawH
          );
        } else {
          console.warn(`Renderer: zablokowano ramkę dla węzła "${node.key}" (${frameKey}): dest ${drawW.toFixed(1)}x${drawH.toFixed(1)} > ${MAX_DEST}`);
          this.drawFallbackNode(c, node, rWorld, allocated, canAlloc);
        }
      } else {
        console.warn(`Renderer: zablokowano ramkę dla węzła "${node.key}" (${frameKey}): source ${fw}x${fh} invalid`);
        this.drawFallbackNode(c, node, rWorld, allocated, canAlloc);
      }
    } else {
      this.drawFallbackNode(c, node, rWorld, allocated, canAlloc);
    }

    // Ikona węzła ze skills.webp na środku ramki — z walidacją rozmiaru.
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
        } else {
          console.warn(`Renderer: zablokowano ikonę dla węzła "${node.key}" (${iconKeyFor(node)}): dest ${iconDrawW.toFixed(1)}x${iconDrawH.toFixed(1)} > ${MAX_ICON_DEST}`);
        }
      } else {
        console.warn(`Renderer: zablokowano ikonę dla węzła "${node.key}" (${iconKeyFor(node)}): source ${iconW}x${iconH} invalid`);
      }
    }

    // Gniazdo klejnotu (dodatkowy krzyż) dla niewykorzystanych jewel socket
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

  /** Fallback: prosta ramka kołowa gdy brak sprite'u lub został zablokowany przez filtr bezpieczeństwa. */
  drawFallbackNode(c, node, rWorld, allocated, canAlloc) {
    c.beginPath();
    c.arc(node.x, node.y, rWorld, 0, Math.PI * 2);
    c.fillStyle = allocated ? '#1e293b' : canAlloc ? '#0f172a' : '#0b0e13';
    c.fill();
    c.beginPath();
    c.arc(node.x, node.y, rWorld, 0, Math.PI * 2);
    c.strokeStyle = allocated ? '#ffffff' : canAlloc ? '#fbbf24' : 'rgba(148, 163, 184, 0.45)';
    c.lineWidth = 1.5 / this.scale;
    c.stroke();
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

  drawLabels() {
    const c = this.ctx;
    // Stały rozmiar fontu w PIKSELACH EKRANU — niezależny od zoomu canvasa.
    // Poprzednia wersja liczyła 12 / scale (przy scale ~0.013 dawało ~923px),
    // co powodowało ogromne napisy wypełniające cały ekran.
    c.font = 'bold 11px sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'top';
    const vw = this.viewportWorld();
    const selected = this.graph.selected;
    for (const node of Object.values(this.graph.nodes)) {
      if (node.x < vw.l || node.x > vw.r || node.y < vw.t || node.y > vw.b) continue;
      const show = node.key === this.hoveredKey || node.key === this.focusedKey ||
        selected.has(node.key);
      if (!show) continue;
      const sx = node.x * this.scale + this.tx;
      const sy = node.y * this.scale + this.ty;
      const r = (FRAME_RADIUS_PX[node.type] || FRAME_RADIUS_PX.normal); // piksele ekranu
      let label = (node.name || '');
      if (label.length > 40) label = label.slice(0, 40) + '…';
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
