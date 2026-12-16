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
      _synthetic: !('x' in rawNode) || !('y' in rawNode),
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
  // (np. niechciane długie linie przez całe drzewo z węzłów startowych klas do odległych węzłów ascendancy).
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

  // Węzły mastery (isMastery) często nie mają pola connections w data.json — są węzłami grupowymi.
  // Aby nie były całkowicie izolowane, łączymy każdy mastery z najbliższymi węzłami w tej samej grupie
  // w promieniu 1000 jednostek świata (typowa odległość w konstelacji mastery to 80-800).
  const MASTERY_PROXIMITY_RADIUS = 1000;
  const MAX_MASTERY_EDGES = 3;
  const masteryNodes = Object.values(nodes).filter(
    n => n.flags.mastery && (!n.connections || n.connections.length === 0) && !n._synthetic
  );
  for (const m of masteryNodes) {
    // Najpierw spróbuj węzły z tej samej grupy
    const groupNodes = Object.values(nodes).filter(
      n => n.group === m.group && n.key !== m.key && !n._synthetic
    );
    let candidates = groupNodes.slice();
    // Jeśli grupa jest singletonem (tylko mastery), szukaj najbliższych węzłów niezależnie od grupy
    if (candidates.length === 0) {
      candidates = Object.values(nodes).filter(
        n => n.key !== m.key && !n._synthetic
      );
    }
    // Sortuj po odległości od mastery
    candidates.sort((a, b) => {
      const da = Math.hypot(m.x - a.x, m.y - a.y);
      const db = Math.hypot(m.x - b.x, m.y - b.y);
      return da - db;
    });
    let added = 0;
    for (const n of candidates) {
      if (added >= MAX_MASTERY_EDGES) break;
      const d = Math.hypot(m.x - n.x, m.y - n.y);
      if (d <= MASTERY_PROXIMITY_RADIUS) {
        edges.push({ from: m.key, to: n.key, orbit: 0, orbitX: 0, orbitY: 0 });
        added++;
      }
    }
  }

  // Węzły notable (isNotable) często nie mają pola connections — łączą je z najbliższymi węzłami w grupie.
  const NOTABLE_PROXIMITY_RADIUS = 1000;
  const MAX_NOTABLE_EDGES = 2;
  const notableNodes = Object.values(nodes).filter(
    n => n.flags.notable && (!n.connections || n.connections.length === 0) && !n._synthetic && !n.flags.mastery
  );
  for (const n of notableNodes) {
    const groupNodes = Object.values(nodes).filter(
      m => m.group === n.group && m.key !== n.key && !m._synthetic
    );
    let candidates = groupNodes.slice();
    if (candidates.length === 0) {
      candidates = Object.values(nodes).filter(
        m => m.key !== n.key && !m._synthetic
      );
    }
    candidates.sort((a, b) => {
      const da = Math.hypot(n.x - a.x, n.y - a.y);
      const db = Math.hypot(n.x - b.x, n.y - b.y);
      return da - db;
    });
    let added = 0;
    for (const m of candidates) {
      if (added >= MAX_NOTABLE_EDGES) break;
      const d = Math.hypot(n.x - m.x, n.y - m.y);
      if (d <= NOTABLE_PROXIMITY_RADIUS) {
        edges.push({ from: n.key, to: m.key, orbit: 0, orbitX: 0, orbitY: 0 });
        added++;
      }
    }
  }

  // Węzły startowe klasy (class start) nie mają connections w data.json — łączą je z najbliższymi węzłami.
  const CLASS_START_PROXIMITY_RADIUS = 1500;
  const MAX_CLASS_START_EDGES = 3;
  const classStartNodes = Object.values(nodes).filter(
    n => (n.group === 0 || n.type === 'classStart') && (!n.connections || n.connections.length === 0) && !n._synthetic
  );
  for (const n of classStartNodes) {
    const groupNodes = Object.values(nodes).filter(
      m => m.group === n.group && m.key !== n.key && !m._synthetic
    );
    let candidates = groupNodes.slice();
    if (candidates.length === 0) {
      candidates = Object.values(nodes).filter(
        m => m.key !== n.key && !m._synthetic
      );
    }
    candidates.sort((a, b) => {
      const da = Math.hypot(n.x - a.x, n.y - a.y);
      const db = Math.hypot(n.x - b.x, n.y - b.y);
      return da - db;
    });
    let added = 0;
    for (const m of candidates) {
      if (added >= MAX_CLASS_START_EDGES) break;
      const d = Math.hypot(n.x - m.x, n.y - m.y);
      if (d <= CLASS_START_PROXIMITY_RADIUS) {
        edges.push({ from: n.key, to: m.key, orbit: 0, orbitX: 0, orbitY: 0 });
        added++;
      }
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

Renderer;





const NORMALIZED_URL = 'data/data.normalized.json';
const RAW_URL = 'data/data.json';

let graph, renderer;
let ui = {};

const el = id => document.getElementById(id);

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
        html += `<div style="font-size:12px;color:#cbd5e1;margin-top:6px">${n.stats.map(s => escapeHtml(cleanupStat(s))).join('<br>')}</div>`;
      }
      tooltip.innerHTML = html;
      lastTooltipKey = key;
    }
    tooltip.style.display = 'block';
  });
}

function cleanupStat(s) {
  // Usuwa surowe tagi nawiasowe np. [BuffMagnitude|Magnitude] -> BuffMagnitude → Magnitude
  return String(s == null ? '' : s)
    .replace(/\[|\]/g, '')
    .replace(/\|/g, ' → ')
    .trim();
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
    renderSelectionSummary();
  } else {
    if (renderer.hoveredKey) showDetails(renderer.hoveredKey); else hideDetails();
  }
}

/** Renderuje podsumowanie wszystkich wybranych węzłów w panelu po prawej. */
function renderSelectionSummary() {
  ui.emptyDetails.style.display = 'none';
  ui.detailContent.style.display = 'block';

  const keys = [...graph.selected];
  const totalStats = {};
  const byType = {};
  for (const k of keys) {
    const n = graph.getNode(k);
    if (!n) continue;
    byType[n.type] = (byType[n.type] || 0) + 1;
    for (const s of (n.stats || [])) {
      totalStats[s] = (totalStats[s] || 0) + 1;
    }
  }

  const statLines = Object.entries(totalStats)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([s, cnt]) => `<li><span style="color:#94a3b8">${escapeHtml(cleanupStat(s))}</span> <span style="color:#22d3ee">×${cnt}</span></li>`)
    .join('');

  let typeSummary = Object.entries(byType)
    .map(([t, c]) => `<span style="color:#94a3b8">${escapeHtml(t)}</span> <span style="color:#22d3ee">×${c}</span>`)
    .join(' · ');

  ui.detailContent.innerHTML = `
    <div class="selection-summary">
      <div class="summary-header">Wybrane węzły: <span style="color:#22d3ee">${keys.length}</span></div>
      <div class="summary-stats">Typy: ${typeSummary || '—'}</div>
      <div class="selection-nodes">
        ${keys.map(k => {
          const n = graph.getNode(k);
          if (!n) return '';
          const stats = (n.stats || []).slice(0, 3).map(s => escapeHtml(cleanupStat(s))).join(', ');
          return `
            <div class="selected-node" data-key="${escapeHtml(k)}" title="${escapeHtml(n.name)}">
              <div class="name">${escapeHtml(n.name)}</div>
              <div class="meta">klucz: ${escapeHtml(k)} · typ: ${n.type} · skill: ${n.skill == null ? '—' : n.skill}</div>
              ${stats ? `<div class="stats">${stats}${n.stats.length > 3 ? ' …' : ''}</div>` : ''}
            </div>`;
        }).join('')}
      </div>
      ${statLines ? `<div class="summary-stats" style="border-top:1px solid #1c2530;">Najczęstsze statystyki:<ul class="stats-list" style="margin-top:4px;">${statLines}</ul></div>` : ''}
    </div>
  `;

  ui.detailContent.querySelectorAll('.selected-node').forEach(el => {
    el.addEventListener('click', () => {
      const key = el.dataset.key;
      renderer.focusedKey = key;
      renderer.centerOnNode(key);
      showDetails(key);
    });
  });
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
    <div class="detail-row"><strong>Statystyki (${n.stats.length}):</strong> <ul class="stats-list">${n.stats.map(s => `<li>${escapeHtml(cleanupStat(s))}</li>`).join('') || '<em>brak</em>'}</ul></div>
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

  renderer = new Renderer(el('tree-canvas'), graph);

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
    .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}
