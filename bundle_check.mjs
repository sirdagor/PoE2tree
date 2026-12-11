// Warstwa normalizacji / adapter schematu dla poe2-skilltree-export.
// Czysty JS (brak DOM) — testowalny w node i w przeglądarce.
//
// Wejście: surowe data.json z repo grindinggear/poe2-skilltree-export
// Wyjście: znormalizowany snapshot ze spójnym schematem, krawędziami grafu,
// metadanymi i listą ostrzeżeń (nie rzuca wyjątków na nieznane klucze).

const SCHEMA_VERSION = 1;

// Klucze węzła obserwowane w rzeczywistym data.json (rekonesans).
// Każdy klucz spoza tej listy w nowej paczy powoduje OSTRZEŻENIE, nie błąd krytyczny.
const KNOWN_NODE_KEYS = new Set([
  'id', 'skill', 'name', 'icon', 'stats', 'group', 'orbit', 'orbitIndex',
  'x', 'y', 'out', 'in', 'connections',
  'isNotable', 'isKeystone', 'isMastery', 'isJewelSocket', 'isAscendancyStart',
  'isGenericAttribute', 'isBlighted', 'isFree', 'isMultipleChoice', 'isMultipleChoiceVariant', 'isMultipleChoiceOption',
  'ascendancyId', 'keystonesInRadius', 'recipe', 'flavourText', 'unlockConstraint',
  'activeEffectImage', 'grantedSkill', 'grantedStrength', 'grantedDexterity',
  'grantedIntelligence', 'classStartIndex', 'grantedPassivePoints',
  'weaponPassivePointsGranted', 'passivePointsGranted', 'multipleChoiceParent',
  'variantEffects', 'hideConnection'
]);

const KNOWN_TOP_LEVEL_KEYS = new Set([
  'tree', 'classes', 'groups', 'nodes', 'skillOverrides', 'jewelSlots',
  'min_x', 'min_y', 'max_x', 'max_y'
]);

const NORMALIZED_NODE_KEYS = new Set(['key', 'type', 'flags', '_raw']);

const TYPE_PRIORITY = [
  'keystone', 'notable', 'mastery', 'jewel', 'ascendancyStart', 'classStart', 'normal'
];

// Domyślny węzeł — brak jakiegokolwiek pola nie psuje aplikacji.
const EMPTY_NODE = {
  id: null, skill: null, name: 'Unnamed node', icon: null,
  stats: [], group: 0, orbit: 0, orbitIndex: 0, x: 0, y: 0,
  out: [], in: [], connections: [],
  type: 'normal', flags: {}, _raw: {}
};

/** Bezpieczna liczba z fallbackiem. */
function num(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/** Bezpieczny string z fallbackiem. */
function str(value, fallback = '') {
  return value == null ? fallback : String(value);
}

/** Bezpieczna tablica z fallbackiem. */
function arr(value, fallback = []) {
  return Array.isArray(value) ? value.slice() : (value == null ? fallback.slice() : fallback.slice());
}

/** Klasyfikacja typu węzła na podstawie rzeczywistych flag w data.json. */
function classifyType(raw, flags) {
  if (flags.keystone) return 'keystone';
  if (flags.notable) return 'notable';
  if (flags.mastery) return 'mastery';
  if (flags.jewel) return 'jewel';
  if (flags.ascendancyStart) return 'ascendancyStart';
  if (raw.group === 0 || raw.classStartIndex != null) return 'classStart';
  return 'normal';
}

function normalize(raw, options = {}) {
  const warnings = [];
  const { preserveRaw = true } = options;

  // --- walidacja poziomu głównego ---
  if (raw == null || typeof raw !== 'object') {
    throw new Error('normalize(): dane wejściowe nie są obiektem');
  }

  const unknownTop = Object.keys(raw).filter(k => !KNOWN_TOP_LEVEL_KEYS.has(k));
  for (const k of unknownTop) {
    warnings.push(`top-level: nieznany klucz "${k}"`);
  }

  const rawNodes = raw.nodes;
  if (rawNodes == null || typeof rawNodes !== 'object' || Array.isArray(rawNodes)) {
    throw new Error('normalize(): pole "nodes" musi być obiektem (słownikiem)');
  }

  const rawIds = Object.keys(rawNodes);
  const nodes = {};
  let nodeCount = 0;

  for (const rawId of rawIds) {
    const rawNode = rawNodes[rawId];
    if (rawNode == null || typeof rawNode !== 'object' || Array.isArray(rawNode)) {
      warnings.push(`węzeł "${rawId}": pominięty, nie jest obiektem`);
      continue;
    }

    const unknownKeys = Object.keys(rawNode).filter(k => !KNOWN_NODE_KEYS.has(k));
    for (const k of unknownKeys) {
      warnings.push(`węzeł "${rawId}": nieznany klucz "${k}"`);
    }

    const flags = {
      notable: !!rawNode.isNotable,
      keystone: !!rawNode.isKeystone,
      mastery: !!rawNode.isMastery,
      jewel: !!rawNode.isJewelSocket,
      ascendancyStart: !!rawNode.isAscendancyStart,
      blighted: !!rawNode.isBlighted,
      free: !!rawNode.isFree,
      multipleChoice: !!rawNode.isMultipleChoice,
      multipleChoiceVariant: !!rawNode.isMultipleChoiceVariant,
      multipleChoiceOption: !!rawNode.isMultipleChoiceOption,
      genericAttribute: !!rawNode.isGenericAttribute,
      hideConnection: !!rawNode.hideConnection
    };

    const node = {
      key: rawId,
      id: str(rawNode.id, rawId),
      skill: rawNode.skill == null ? null : num(rawNode.skill, null),
      name: str(rawNode.name, `Node ${rawId}`),
      icon: str(rawNode.icon),
      stats: arr(rawNode.stats).map(s => str(s)),
      group: num(rawNode.group, 0),
      orbit: num(rawNode.orbit, 0),
      orbitIndex: num(rawNode.orbitIndex, 0),
      x: num(rawNode.x, 0),
      y: num(rawNode.y, 0),
      out: arr(rawNode.out).map(s => str(s)).filter(Boolean),
      in: arr(rawNode.in).map(s => str(s)).filter(Boolean),
      connections: arr(rawNode.connections).map(c => {
        if (c == null || typeof c !== 'object') return null;
        return {
          to: str(c.to),
          orbit: num(c.orbit, 0),
          orbitX: num(c.orbitX, 0),
          orbitY: num(c.orbitY, 0)
        };
      }).filter(c => c && c.to !== ''),
      type: classifyType(rawNode, flags),
      flags,
      _raw: preserveRaw ? rawNode : {}
    };
    nodes[node.key] = node;
    nodeCount++;
  }

  // --- walidacja spójności grafu ---
  // Źródłem prawdy dla krawędzi jest wyłącznie pole `connections` (tablica obiektów {to, orbit, orbitX, orbitY}).
  // Pole `out` to osobna struktura (lista ID stringów) nie powiązana 1:1 z `connections` — nie służy do rysowania krawędzi.
  // Nie dorabiamy sztucznych krawędzi z `out`, aby nie tworzyć połączeń, których nie ma w danych GGG
  // (np. niechciane linie do węzłów ascendancy).
  const edges = [];
  const edgeWarnings = [];
  for (const node of Object.values(nodes)) {
    for (const c of node.connections) {
      if (!nodes[c.to]) {
        edgeWarnings.push(`krawędź "${node.id}" -> "${c.to}": cel nie istnieje w węzłach`);
        continue;
      }
      edges.push({ from: node.key, to: c.to, orbit: c.orbit, orbitX: c.orbitX, orbitY: c.orbitY });
    }
  }

  warnings.push(...edgeWarnings);

  // Klasy, grupy, sloty jewel, granice
  const classes = Array.isArray(raw.classes) ? raw.classes.slice() : [];
  const groups = raw.groups && typeof raw.groups === 'object' ? raw.groups : {};
  const jewelSlots = Array.isArray(raw.jewelSlots) ? raw.jewelSlots.map(Number).filter(Number.isFinite) : [];

  const xs = Object.values(nodes).map(n => n.x);
  const ys = Object.values(nodes).map(n => n.y);
  const bounds = {
    min_x: xs.length ? Math.min(...xs) : (raw.min_x != null ? num(raw.min_x) : 0),
    min_y: ys.length ? Math.min(...ys) : (raw.min_y != null ? num(raw.min_y) : 0),
    max_x: xs.length ? Math.max(...xs) : (raw.max_x != null ? num(raw.max_x) : 0),
    max_y: ys.length ? Math.max(...ys) : (raw.max_y != null ? num(raw.max_y) : 0)
  };

  // skillOverrides jako uzupełnienie nazw/statystyk (np. atrybuty bez nazwy w nodes)
  const skillOverrides = raw.skillOverrides && typeof raw.skillOverrides === 'object' ? raw.skillOverrides : {};
  for (const [skillId, override] of Object.entries(skillOverrides)) {
    const node = Object.values(nodes).find(n => n.skill != null && String(n.skill) === skillId);
    if (node && override.name && (!node.name || node.name.startsWith('Node '))) {
      node.name = override.name;
    }
  }

  return {
    nodeCount,
    edgeCount: edges.length,
    nodes,
    edges,
    classes,
    groups,
    jewelSlots,
    bounds,
    tree: str(raw.tree),
    meta: {
      schemaVersion: SCHEMA_VERSION,
      generatedAt: new Date().toISOString(),
      sourceKeys: Object.keys(raw),
      nodeCount,
      edgeCount: edges.length,
      warnings,
      warningCount: warnings.length,
      ok: warnings.length === 0
    }
  };
}

/** Różnica między dwoma snapshotami: nowe/usunięte węzły, zmienione pola, nowe klucze schematu. */
function diffSnapshots(oldSnapshot, newSnapshot) {
  const oldIds = new Set(Object.keys(oldSnapshot.nodes || {}));
  const newIds = new Set(Object.keys(newSnapshot.nodes || {}));
  const added = [...newIds].filter(id => !oldIds.has(id));
  const removed = [...oldIds].filter(id => !newIds.has(id));
  const changed = [];
  const schemaChanges = { addedTopLevel: [], removedTopLevel: [], addedNodeKeys: [], removedNodeKeys: [] };

  const oldTop = Object.keys(oldSnapshot.meta.sourceKeys || []);
  const newTop = Object.keys(newSnapshot.meta.sourceKeys || []);
  for (const k of newTop) if (!oldTop.includes(k)) schemaChanges.addedTopLevel.push(k);
  for (const k of oldTop) if (!newTop.includes(k)) schemaChanges.removedTopLevel.push(k);

  const commonIds = [...newIds].filter(id => oldIds.has(id));
  const knownNodeKeysList = [...KNOWN_NODE_KEYS];
  for (const id of commonIds) {
    const a = oldSnapshot.nodes[id];
    const b = newSnapshot.nodes[id];
    const diffFields = {};
    const allFields = new Set([...Object.keys(a || {}), ...Object.keys(b || {})]);
    for (const f of allFields) {
      if (f === '_raw') continue;
      const av = JSON.stringify(a?.[f]);
      const bv = JSON.stringify(b?.[f]);
      if (av !== bv) diffFields[f] = { before: a?.[f], after: b?.[f] };
    }
    if (Object.keys(diffFields).length) {
      changed.push({ id, name: b.name, fields: diffFields });
    }
  }

  // klucze węzłów spoza znanego zestawu w nowym snapsie (pomijamy pola dodane przez normalizator)
  for (const id of newIds) {
    const node = newSnapshot.nodes[id];
    for (const k of Object.keys(node || {})) {
      if (NORMALIZED_NODE_KEYS.has(k)) continue;
      if (!KNOWN_NODE_KEYS.has(k)) {
        schemaChanges.addedNodeKeys.push({ id, key: k });
      }
    }
  }
  schemaChanges.addedNodeKeysTotal = schemaChanges.addedNodeKeys.length;
  schemaChanges.addedNodeKeys = schemaChanges.addedNodeKeys.slice(0, 25);

  return {
    addedCount: added.length,
    removedCount: removed.length,
    added,
    removed,
    changedCount: changed.length,
    changed,
    schemaChanges,
    summary: `Dodano ${added.length} węzłów, usunięto ${removed.length}, zmieniono ${changed.length} węzłów.`
  };
}

{ normalize, diffSnapshots, SCHEMA_VERSION, KNOWN_NODE_KEYS, KNOWN_TOP_LEVEL_KEYS };


// Model grafu drzewa umiejętności na warstwie znormalizowanej danych.
// Czysty JS (brak DOM).

class SkillGraph {
  constructor(snapshot) {
    this.snapshot = snapshot;
    this.nodes = snapshot.nodes || {};        // key -> node
    this.edges = snapshot.edges || [];        // {from, to, orbit, orbitX, orbitY}
    this.adjacency = new Map();               // key -> Set<key> (obustronne)
    this.outgoing = new Map();                // key -> Set<key>
    this.incoming = new Map();                // key -> Set<key>

    for (const key of Object.keys(this.nodes)) {
      this.adjacency.set(key, new Set());
      this.outgoing.set(key, new Set());
      this.incoming.set(key, new Set());
    }
    for (const e of this.edges) {
      if (this.nodes[e.from] && this.nodes[e.to]) {
        this.outgoing.get(e.from).add(e.to);
        this.incoming.get(e.to).add(e.from);
        this.adjacency.get(e.from).add(e.to);
        this.adjacency.get(e.to).add(e.from);
      }
    }

    this.selected = new Set();   // klucze wybranych/przydzielonych węzłów
    this.hovered = null;         // klucz pod myszką
    this.focused = null;         // klucz z wyników wyszukiwania
  }

  getNode(key) {
    return this.nodes[key] || null;
  }

  getNodeBySkill(skill) {
    for (const n of Object.values(this.nodes)) {
      if (n.skill == skill) return n;
    }
    return null;
  }

  nodeKeys() {
    return Object.keys(this.nodes);
  }

  /** Klasy startowe: węzły z group === 0 lub type === 'classStart'. */
  startKeys() {
    return this.nodeKeys().filter(k => this.nodes[k].group === 0 || this.nodes[k].type === 'classStart');
  }

  /** Węzły typu jubileuszowego gniazda (jewel socket). */
  jewelKeys() {
    return this.nodeKeys().filter(k => this.nodes[k].flags.jewel || this.nodes[k].isJewelSocket);
  }

  /** Sąsiedzi węzła. */
  neighbors(key) {
    const s = this.adjacency.get(key);
    return s ? [...s] : [];
  }

  /** Najkrótsza ścieżka (BFS) między dwoma kluczami lub null. */
  findPath(from, to) {
    if (!this.nodes[from] || !this.nodes[to]) return null;
    if (from === to) return [from];
    const visited = new Set([from]);
    const parent = new Map();
    const queue = [from];
    while (queue.length) {
      const cur = queue.shift();
      for (const nb of this.neighbors(cur)) {
        if (visited.has(nb)) continue;
        visited.add(nb);
        parent.set(nb, cur);
        if (nb === to) {
          const path = [to];
          let p = cur;
          while (p !== undefined) { path.push(p); p = parent.get(p); }
          return path.reverse();
        }
        queue.push(nb);
      }
    }
    return null;
  }

  /** Ścieżki alokacji: z każdego startowego węzła do każdego wybranego. */
  allocationPaths() {
    const paths = [];
    const starts = this.startKeys();
    for (const target of this.selected) {
      let best = null;
      for (const s of starts) {
        const p = this.findPath(s, target);
        if (p && (!best || p.length < best.length)) best = p;
      }
      if (best) paths.push(best);
    }
    return paths;
  }

  isSelected(key) {
    return this.selected.has(key);
  }

  setHover(key) {
    this.hovered = key;
  }

  setFocus(key) {
    this.focused = key;
  }

  selectionChanged() {
    this._allocationEdgesDirty = true;
    this._allocationEdgesCache = null;
  }

  toggle(key) {
    if (this.selected.has(key)) this.selected.delete(key);
    else this.selected.add(key);
    this.selectionChanged();
    return this.isSelected(key);
  }

  select(key, exclusive = false) {
    if (exclusive) this.selected.clear();
    this.selected.add(key);
    this.selectionChanged();
  }

  clearSelection() {
    this.selected.clear();
    this.selectionChanged();
  }

  /** Zbiór krawędzi leżących na ścieżkach alokacji (para kluczy posortowana), z cache'em invalidowanym przy zmianie wyboru. */
  allocationEdgeSet() {
    if (!this._allocationEdgesDirty && this._allocationEdgesCache) return this._allocationEdgesCache;
    const set = new Set();
    const paths = this.allocationPaths();
    for (const p of paths) {
      for (let i = 0; i < p.length - 1; i++) {
        const a = p[i], b = p[i + 1];
        set.add(a < b ? `${a}|${b}` : `${b}|${a}`);
      }
    }
    this._allocationEdgesCache = set;
    this._allocationEdgesDirty = false;
    return set;
  }

  /** Czy węzeł można obecnie przydzielić (sąsiaduje z wybranym lub jest startowy). */
  canAllocate(key) {
    if (this.selected.has(key)) return false;
    if (this.startKeys().includes(key)) return true;
    for (const s of this.selected) {
      if (this.adjacency.get(s)?.has(key)) return true;
    }
    return false;
  }
  search(query) {
    const q = (query || '').toLowerCase().trim();
    if (!q) return [];
    const results = [];
    for (const n of Object.values(this.nodes)) {
      let score = 0;
      const name = (n.name || '').toLowerCase();
      if (name.includes(q)) score += 10;
      if (name.startsWith(q)) score += 20;
      if (n.id && n.id.toLowerCase().includes(q)) score += 5;
      for (const s of n.stats) {
        if (s.toLowerCase().includes(q)) { score += 8; break; }
      }
      if (score > 0) results.push({ node: n, score });
    }
    results.sort((a, b) => b.score - a.score || (a.node.name || '').localeCompare(b.node.name || ''));
    return results.slice(0, 100);
  }
}

SkillGraph;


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

class Renderer {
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

Renderer;





const NORMALIZED_URL = 'data/data.normalized.json';
const RAW_URL = 'data/data.json';
const ASSET_BASE = 'assets';

let graph, renderer;
let ui = {};

const el = id => document.getElementById(id);

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Nie można załadować: ' + url));
    img.src = url;
  });
}

function loadJson(url) {
  return fetch(url, { cache: 'no-cache' }).then(r => {
    if (!r.ok) throw new Error('Brak zasobu: ' + url + ' (' + r.status + ')');
    return r.json();
  });
}

async function loadAssets() {
  // W trybie standalone (file://) fetch do assetów jest blokowany przez CORS.
  // Łapiemy błędy i zwracamy puste zasoby — renderer ma fallback do prostych kół/ramek.
  let skillsData = {}, frameData = {}, lineData = {};
  let skillsImg = null, frameImg = null, lineImg = null;
  try {
    const [sd, fd, ld] = await Promise.all([
      loadJson(ASSET_BASE + '/skills.json'),
      loadJson(ASSET_BASE + '/frame.json'),
      loadJson(ASSET_BASE + '/line.json')
    ]);
    skillsData = sd; frameData = fd; lineData = ld;
  } catch (e) {
    console.warn("Nie można załadować danych sprite'ów (tryb standalone):", e.message);
  }
  try {
    const [si, fi, li] = await Promise.all([
      loadImage(ASSET_BASE + '/skills.webp'),
      loadImage(ASSET_BASE + '/frame.webp'),
      loadImage(ASSET_BASE + '/line.webp')
    ]);
    skillsImg = si; frameImg = fi; lineImg = li;
  } catch (e) {
    console.warn("Nie można załadować obrazów sprite'ów (tryb standalone):", e.message);
  }
  return { skillsData, frameData, lineData, skillsImg, frameImg, lineImg };
}

async function loadSnapshot() {
  const status = el('status');
  try {
    let raw;
    if (typeof window !== 'undefined' && document.getElementById('poe2-raw-data')) {
      raw = JSON.parse(atob(document.getElementById('poe2-raw-data').textContent));
    } else {
      const res = await fetch(RAW_URL, { cache: 'no-cache' });
      if (!res.ok) throw new Error('snapshot niedostępny');
      raw = await res.json();
    }
    const snapshot = normalize(raw);
    status.textContent = `Wczytano dane: ${snapshot.meta.nodeCount} wezlow, ${snapshot.meta.edgeCount} krawedzi, ostrzezen: ${snapshot.meta.warningCount}`;
    status.className = snapshot.meta.warningCount ? 'warn' : 'ok';
    return snapshot;
  } catch (err) {
    status.textContent = 'BŁĄD: ' + err.message;
    status.className = 'error';
    throw err;
  }
}

function showSchemaWarnings(snapshot) {
  const box = el('schema-warnings');
  const body = el('schema-warnings-body');
  const btn = el('btn-schema-details');
  const warnings = (snapshot.meta && snapshot.meta.warnings) || [];
  if (!warnings.length) {
    box.style.display = 'none';
    return;
  }
  el('warn-count').textContent = warnings.length;
  el('warn-text').textContent = warnings.join('; ');
  box.style.display = 'block';
  body.style.display = 'none';
  btn.textContent = 'Pokaż szczegóły';
  btn.onclick = () => {
    const show = body.style.display === 'none';
    body.style.display = show ? 'block' : 'none';
    btn.textContent = show ? 'Ukryj szczegóły' : 'Pokaż szczegóły';
  };
}

function initUI() {
  ui.search = el('search');
  ui.results = el('results');
  ui.counter = el('selected-count');
  ui.details = el('details');
  ui.emptyDetails = el('details-empty');
  ui.detailContent = el('detail-content');

  el('btn-fit').addEventListener('click', () => renderer.fitToBounds());
  el('btn-reset').addEventListener('click', () => renderer.resetView());
  el('btn-export').addEventListener('click', exportSelection);
  el('btn-import').addEventListener('click', () => el('file-import').click());
  el('file-import').addEventListener('change', handleImport);
  el('btn-clear').addEventListener('click', clearSelection);

  ui.search.addEventListener('input', e => {
    const q = e.target.value.trim();
    renderResults(graph.search(q));
    if (!q) { renderer.focusedKey = null; renderer.draw(); }
  });
  el('btn-search-clear').addEventListener('click', () => {
    ui.search.value = '';
    renderResults([]);
    renderer.focusedKey = null;
    renderer.draw();
  });

  const tooltip = el('tooltip');
  let lastTooltipKey = null;
  el('tree-canvas').addEventListener('mousemove', (e) => {
    const key = renderer.getHoveredKey();
    if (!key) {
      tooltip.style.display = 'none';
      lastTooltipKey = null;
      return;
    }
    const rect = el('tree-canvas').getBoundingClientRect();
    tooltip.style.left = (e.clientX - rect.left + 14) + 'px';
    tooltip.style.top = (e.clientY - rect.top + 14) + 'px';
    if (key !== lastTooltipKey) {
      const n = graph.getNode(key);
      let html = `<div style="font-weight:bold;color:#f8fafc">${escapeHtml(n.name)}</div>`;
      html += `<div style="font-size:11px;color:#94a3b8;margin-top:2px">${escapeHtml(n.type)} · Skill ${n.skill == null ? '—' : n.skill}</div>`;
      if (n.stats && n.stats.length) {
        html += `<div style="font-size:12px;color:#cbd5e1;margin-top:6px">${n.stats.map(s => escapeHtml(s)).join('<br>')}</div>`;
      }
      tooltip.innerHTML = html;
      lastTooltipKey = key;
    }
    tooltip.style.display = 'block';
  });
}

function hideDetails() {
  ui.emptyDetails.style.display = 'block';
  ui.detailContent.style.display = 'none';
}

function renderSelection() {
  updateCounter();
  renderer.selectedKeys = new Set(graph.selected);
  renderer.draw();
  if (graph.selected.size) {
    const last = [...graph.selected].pop();
    showDetails(last);
  } else {
    if (renderer.hoveredKey) showDetails(renderer.hoveredKey); else hideDetails();
  }
}

function renderResults(results) {
  ui.results.innerHTML = '';
  for (const { node, score } of results) {
    const div = document.createElement('div');
    div.className = 'result';
    div.tabIndex = 0;
    div.innerHTML = `<div class="result-name">${escapeHtml(node.name)}</div>
                     <div class="result-meta">klucz: ${escapeHtml(node.key)} · typ: ${node.type} · statystyki: ${node.stats.length}</div>`;
    div.addEventListener('click', () => centerOn(node.key));
    div.addEventListener('keydown', e => { if (e.key === 'Enter') centerOn(node.key); });
    ui.results.appendChild(div);
  }
  if (results.length) renderer.focusedKey = results[0].node.key;
  else renderer.focusedKey = null;
  renderer.draw();
}

function centerOn(key) {
  const n = graph.getNode(key);
  if (!n) return;
  renderer.focusedKey = key;
  const cx = renderer.canvas.clientWidth / 2;
  const cy = renderer.canvas.clientHeight / 2;
  renderer.tx = cx - n.x * renderer.scale;
  renderer.ty = cy - n.y * renderer.scale;
  renderer.draw();
  el('search').value = '';
  renderResults([]);
  showDetails(key);
}

function updateCounter() {
  ui.counter.textContent = graph.selected.size;
}

function showDetails(key) {
  const n = graph.getNode(key);
  ui.emptyDetails.style.display = 'none';
  ui.detailContent.style.display = 'block';
  const starts = graph.startKeys().includes(key) ? ' <span class="badge">start klasy</span>' : '';
  const flags = [];
  if (n.flags.keystone) flags.push('keystone');
  if (n.flags.notable) flags.push('notable');
  if (n.flags.mastery) flags.push('mastery');
  if (n.flags.jewel) flags.push('gniazdo klejnotu');
  if (n.flags.ascendancyStart) flags.push('start akordeonu');
  if (n.flags.blighted) flags.push('zahaczony');
  const connections = graph.outgoing.get(n.key) || new Set();
  ui.detailContent.innerHTML = `
    <div class="detail-row"><strong>Nazwa:</strong> ${escapeHtml(n.name)}${starts}</div>
    <div class="detail-row"><strong>Klucz:</strong> ${escapeHtml(n.key)}</div>
    <div class="detail-row"><strong>Skill ID:</strong> ${n.skill == null ? '—' : n.skill}</div>
    <div class="detail-row"><strong>Typ:</strong> ${escapeHtml(n.type)} ${flags.length ? `<span class="badges">${flags.map(f => `<span class="badge">${escapeHtml(f)}</span>`).join('')}</span>` : ''}</div>
    <div class="detail-row"><strong>Pozycja:</strong> ${n.x.toFixed(1)}, ${n.y.toFixed(1)} · grupa: ${n.group} · orbita: ${n.orbit}</div>
    <div class="detail-row"><strong>Statystyki (${n.stats.length}):</strong> <ul class="stats-list">${n.stats.map(s => `<li>${escapeHtml(s)}</li>`).join('') || '<em>brak</em>'}</ul></div>
    <div class="detail-row"><strong>Wychodzące połączenia (${connections.size}):</strong> ${[...connections].map(t => {
      const tn = graph.getNode(t);
      return `<a href="#" class="node-link" data-key="${escapeHtml(t)}">${escapeHtml(tn ? tn.name : t)}</a>`;
    }).join(' ') || '<em>brak</em>'}</div>
  `;
  ui.detailContent.querySelectorAll('.node-link').forEach(a => {
    a.addEventListener('click', e => { e.preventDefault(); centerOn(a.dataset.key); });
  });
}

function clearSelection() {
  graph.clearSelection();
  renderer.selectedKeys.clear();
  renderSelection();
}

function exportSelection() {
  const payload = {
    exportedAt: new Date().toISOString(),
    source: RAW_URL,
    selectedKeys: [...graph.selected],
    selectedIds: [...graph.selected].map(k => graph.getNode(k)).filter(Boolean).map(n => n.id)
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'poe2-selection.json';
  a.click();
  URL.revokeObjectURL(url);
}

function handleImport(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = ev => {
    try {
      const data = JSON.parse(ev.target.result);
      const keys = data.selectedKeys || data.selected || [];
      graph.clearSelection();
      let imported = 0;
      for (const k of keys) {
        if (graph.getNode(k)) { graph.selected.add(k); imported++; }
      }
      renderSelection();
      el('import-msg').textContent = `Zaimportowano ${imported} z ${keys.length} wezlow.`;
      setTimeout(() => el('import-msg').textContent = '', 4000);
    } catch (err) {
      el('import-msg').textContent = 'Błąd importu: ' + err.message;
    }
  };
  reader.readAsText(file);
  e.target.value = '';
}

async function main() {
  const snapshot = await loadSnapshot();
  showSchemaWarnings(snapshot);
  graph = new SkillGraph(snapshot);

  // Załaduj zasoby graficzne (sprite'ów)
  const assets = await loadAssets();
  renderer = new Renderer(el('tree-canvas'), graph);
  renderer.setAssets({
    skills: assets.skillsImg,
    frame: assets.frameImg,
    line: assets.lineImg
  });
  renderer.setSpriteData(assets.skillsData.frames, assets.frameData.frames, assets.lineData.frames);

  renderer.onSelectionChange = renderSelection;
  renderer.setSize(el('tree-canvas').clientWidth, el('tree-canvas').clientHeight);
  renderer.fitToBounds();

  window.addEventListener('resize', () => {
    renderer.setSize(el('tree-canvas').clientWidth, el('tree-canvas').clientHeight);
    renderer.draw();
  });

  window.__poe = { graph, renderer };
  initUI();

  // Szczegóły po najechaniu (gdy nic nie wybrane)
  const origDraw = renderer.draw.bind(renderer);
  let lastHover = null;
  const drawWithHover = () => {
    origDraw();
    if (renderer.hoveredKey !== lastHover && graph.selected.size === 0) {
      lastHover = renderer.hoveredKey;
      lastHover ? showDetails(lastHover) : hideDetails();
    }
  };
  renderer.draw = drawWithHover;
}

main().catch(err => {
  document.getElementById('status').textContent = 'BŁĄD: ' + err.message;
  document.getElementById('status').className = 'error';
  console.error(err);
});

function escapeHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/\"/g, '&quot;').replace(/'/g, '&#039;');
}
