
/* ===== normalizer ===== */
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
        edges.push({ from: m.key, to: n.key, orbit: 0, orbitX: 0, orbitY: 0, synthetic: true });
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
        edges.push({ from: n.key, to: m.key, orbit: 0, orbitX: 0, orbitY: 0, synthetic: true });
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
        edges.push({ from: n.key, to: m.key, orbit: 0, orbitX: 0, orbitY: 0, synthetic: true });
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




/* ===== graph ===== */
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
    this.activeStartKey = null;  // klucz punktu startowego wybranej klasy
    this._startKeys = Object.keys(this.nodes).filter(k => this.nodes[k].group === 0 || this.nodes[k].type === 'classStart');
    this._startKeySet = new Set(this._startKeys);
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
    return this._startKeys;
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

  /** Najkrótsza ścieżka od aktywnego startu lub już wybranych węzłów do target (BFS). */
  findPathToTarget(target) {
    const tNode = this.nodes[target];
    if (!tNode || tNode.hidden || tNode.type === 'mastery' || target === 'root') return null;
    if (target === this.activeStartKey) return null;

    const rootSet = new Set(this.activeStartKey ? [this.activeStartKey] : this._startKeys);
    for (const s of this.selected) rootSet.add(s);
    if (!rootSet.size) return [target];

    const visited = new Set(rootSet);
    const parent = new Map();
    const queue = [...rootSet];
    let head = 0;
    while (head < queue.length) {
      const cur = queue[head++];
      for (const nb of this.neighbors(cur)) {
        if (visited.has(nb)) continue;
        const nbNode = this.nodes[nb];
        if (!nbNode || nbNode.hidden || nbNode.type === 'mastery' || nb === 'root') continue;
        visited.add(nb);
        parent.set(nb, cur);
        if (nb === target) {
          const path = [target];
          let p = cur;
          while (p !== undefined && !rootSet.has(p)) {
            path.push(p);
            p = parent.get(p);
          }
          return path.reverse();
        }
        queue.push(nb);
      }
    }
    return null;
  }

  /** Usuwa węzeł oraz wszystkie wybrane węzły odcięte od punktu startowego. */
  unallocate(target) {
    if (!this.selected.has(target)) return false;
    this.selected.delete(target);
    const roots = this.activeStartKey ? [this.activeStartKey] : this._startKeys;
    const reachable = new Set();
    const queue = [];
    for (const r of roots) {
      if (r === this.activeStartKey || this.selected.has(r)) {
        reachable.add(r);
        queue.push(r);
      }
    }
    let head = 0;
    while (head < queue.length) {
      const cur = queue[head++];
      for (const nb of this.neighbors(cur)) {
        if (!reachable.has(nb) && this.selected.has(nb)) {
          reachable.add(nb);
          queue.push(nb);
        }
      }
    }
    for (const s of [...this.selected]) {
      if (!reachable.has(s)) this.selected.delete(s);
    }
    this.selectionChanged();
    return true;
  }

  /** Zaznacza najkrótszą ścieżkę do węzła lub odznacza węzeł z odciętymi gałęziami. */
  togglePath(key) {
    if (this.selected.has(key)) {
      this.unallocate(key);
      return false;
    }
    const path = this.findPathToTarget(key);
    if (!path || !path.length) return false;
    for (const k of path) {
      if (k !== this.activeStartKey) this.selected.add(k);
    }
    this.selectionChanged();
    return true;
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

  setActiveStart(key) {
    this.activeStartKey = key || null;
  }

  /** Czy węzeł można obecnie przydzielić (sąsiaduje z wybranym lub ze startem aktywnej klasy). */
  canAllocate(key) {
    if (this.selected.has(key)) return false;
    if (this.activeStartKey) {
      if (key === this.activeStartKey) return false;
      if (this.adjacency.get(this.activeStartKey)?.has(key)) return true;
    } else if (this._startKeySet.has(key)) {
      return true;
    }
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




/* ===== renderer ===== */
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




/* ===== official ===== */
// Pure-JS Canvas 2D renderer drzewa umiejętności PoE2 (bez zewnętrznych plików graficznych).

const R = [0, 82, 162, 335, 493, 662, 846, 251, 1080, 1322]; // promienie orbit
const CLASSES = ['Monk','Witch','Ranger','Duelist','Shadow','Warrior','Sorceress','Huntress','Mercenary','Druid'];

function nodeAccent(raw) {
  const icon = (raw.icon || '').toLowerCase();
  if (raw.isJewelSocket) return '#60a5fa';
  if (raw.isKeystone) return '#f59e0b';
  if (/fire|burn|ignite|life|health|armour|strength|melee|axe|mace|slam/.test(icon)) return '#e06c44';
  if (/cold|ice|freeze|mana|energy|shield|spell|lightning|shock|int/.test(icon)) return '#4da6e8';
  if (/poison|chaos|dex|evasion|bow|crit|speed|green|venom/.test(icon)) return '#7bc950';
  return '#d4af5a';
}

const STATE = { a: 'Allocated', c: 'CanAllocate', u: 'Unallocated' };

async function loadAtlas(name) {
  const embedded = typeof window !== 'undefined' && window.__POE2_ASSETS__?.[name];
  const json = embedded ? embedded.json : await (await fetch(`../../assets/${name}.json`)).json();
  const img = new Image();
  img.src = embedded ? embedded.dataUrl : `../../assets/${name}.webp`;
  await img.decode();
  return { img, frames: json.frames, scale: Number(json.meta.scale) || 1 };
}

function makeGlowSprite(active) {
  const os = document.createElement('canvas');
  os.width = os.height = 128;
  const ctx = os.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  if (active) {
    grad.addColorStop(0, 'rgba(238, 213, 146, 0.28)');
    grad.addColorStop(0.55, 'rgba(180, 140, 65, 0.10)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  } else {
    grad.addColorStop(0, 'rgba(85, 80, 68, 0.14)');
    grad.addColorStop(0.6, 'rgba(40, 38, 34, 0.06)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  return os;
}

class OfficialRenderer extends Renderer {
  async load(raw = null) {
    this.raw = raw || await (await fetch('../data/data.json')).json();
    this._nodes = Object.values(this.graph.nodes);
    this.home = new Map(this._nodes.map(n => [n.key, [n.x, n.y]]));
    this._glowIdle = makeGlowSprite(false);
    this._glowActive = makeGlowSprite(true);

    try {
      const names = ['skills', 'skills-disabled', 'frame', 'group-background', 'mastery-effect-active', 'mastery-effect-disabled'];
      this.atlases = await Promise.all(names.map(loadAtlas));
    } catch (err) {
      console.warn('Nie udało się załadować atlasów, używam trybu wektorowego JS:', err.message);
      this.atlases = null;
    }

    this._masteryNodes = [];
    this._skillNodes = [];
    const atActive = this.atlases?.[0], atInactive = this.atlases?.[1], atFrame = this.atlases?.[2];
    const atMActive = this.atlases?.[4], atMDisabled = this.atlases?.[5];

    for (const n of this._nodes) {
      const rn = this.raw.nodes[n.key];
      if (!rn) continue;
      if (rn.activeEffectImage) {
        if (atMActive && atMDisabled) {
          n._mAct = atMActive.frames[`masteryEffectActive:${rn.activeEffectImage}`]?.frame || null;
          n._mInact = atMDisabled.frames[`masteryEffectInactive:${rn.activeEffectImage}`]?.frame || null;
          n._mDis = atMDisabled.frames[`masteryEffectDisabled:${rn.activeEffectImage}`]?.frame || null;
        }
        this._masteryNodes.push(n);
      }
      if (n.type !== 'classStart' && !rn.classStartIndex && !rn.isMastery) {
        const kind = rn.isKeystone ? 'keystone' : rn.isNotable ? 'notable' : rn.isJewelSocket ? 'jewel' : 'normal';
        n._kind = kind;
        n._baseR = kind === 'keystone' ? 62 : kind === 'notable' ? 42 : kind === 'jewel' ? 40 : rn.isAscendancyStart ? 36 : 26;
        n._accent = nodeAccent(rn);
        n._isAscStart = !!rn.isAscendancyStart;

        if (this.atlases) {
          if (rn.isAscendancyStart) {
            n._fAscStart = atFrame.frames['frame:AscendancyStartNode']?.frame || null;
          } else {
            if (!rn.isJewelSocket && rn.icon) {
              n._iconA = atActive.frames[`${kind}Active:${rn.icon}`]?.frame || null;
              n._iconU = atInactive.frames[`${kind}Inactive:${rn.icon}`]?.frame || null;
            }
            const asc = rn.ascendancyId ? 'AscendancyFrame' : '';
            const mkFrame = (st) => {
              let fk;
              if (rn.isJewelSocket) fk = 'JewelFrame' + STATE[st];
              else if (kind === 'keystone') fk = 'KeystoneFrame' + STATE[st];
              else if (asc) fk = asc + (kind === 'notable' ? 'Notable' : 'Normal') + STATE[st];
              else if (kind === 'notable') fk = 'NotableFrame' + STATE[st];
              else fk = { a: 'PSSkillFrameActive', c: 'PSSkillFrameHighlighted', u: 'PSSkillFrame' }[st];
              return atFrame.frames['frame:' + fk]?.frame || null;
            };
            n._frameA = mkFrame('a');
            n._frameC = mkFrame('c');
            n._frameU = mkFrame('u');
          }
        }
        this._skillNodes.push(n);
      }
    }
    await this.setClass('Monk');
    this.fitToBounds();
  }

  _buildEdgeCache() {
    const G = this.raw.groups;
    const list = [];
    const seen = new Set();

    const addEdge = (from, to, orbit, orbitX, orbitY) => {
      const a = this.graph.nodes[from], b = this.graph.nodes[to];
      if (!a || !b || a.hidden || b.hidden) return;
      const ra = this.raw.nodes[from], rb = this.raw.nodes[to];
      if (!ra || !rb || ra.hideConnection || rb.hideConnection) return;
      if (ra.ascendancyId !== rb.ascendancyId || a.type === 'mastery' || b.type === 'mastery') return;
      const pk = from < to ? `${from}|${to}` : `${to}|${from}`;
      if (seen.has(pk)) return;
      seen.add(pk);
      this.graph.adjacency.get(from)?.add(to);
      this.graph.adjacency.get(to)?.add(from);

      let center = null;
      if (orbit && (orbitX || orbitY)) {
        center = [orbitX, orbitY];
      } else {
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), r = R[Math.abs(orbit)];
        if (r && d < r * 2) {
          const p = Math.sqrt(r * r - d * d / 4) * Math.sign(orbit);
          center = [a.x + dx / 2 + p * dy / d, a.y + dy / 2 - p * dx / d];
        } else if (!orbit && ra.group === rb.group && ra.orbit === rb.orbit && ra.orbit && !ra.ascendancyId) {
          center = [G[ra.group].x, G[ra.group].y];
        }
      }

      let arc = null;
      if (center) {
        const [x, y] = center;
        const s = Math.atan2(a.y - y, a.x - x), t = Math.atan2(b.y - y, b.x - x);
        const turn = (t - s + Math.PI * 4) % (Math.PI * 2);
        arc = { x, y, r: Math.hypot(a.x - x, a.y - y), s, t, ccw: turn > Math.PI };
      }
      const pad = arc ? 900 : 50;
      list.push({
        e: { from, to }, a, b, arc,
        ascId: ra.ascendancyId || '',
        minX: Math.min(a.x, b.x) - pad,
        maxX: Math.max(a.x, b.x) + pad,
        minY: Math.min(a.y, b.y) - pad,
        maxY: Math.max(a.y, b.y) + pad
      });
    };

    // 1. Najpierw krawędzie z `connections` (mają dokładne łuki orbit/orbitX/orbitY).
    for (const e of this.graph.edges) {
      if (e.synthetic) continue;
      addEdge(e.from, e.to, e.orbit, e.orbitX, e.orbitY);
    }

    // 2. Następnie pozostałe rzeczywiste połączenia z `out` (w tym łuki w grupie i połączenia do notable).
    for (const n of this._nodes) {
      if (n.key === 'root' || n.hidden) continue;
      const rn = this.raw.nodes[n.key];
      if (!rn?.out) continue;
      for (const to of rn.out) {
        if (to === 'root') continue;
        addEdge(n.key, String(to), 0, 0, 0);
      }
    }

    this._edgeCache = list;
  }

  async setBackgroundClass(className) {
    if (!className) return;
    const normalized = CLASSES.find(c => c.toLowerCase() === String(className).toLowerCase());
    if (normalized) await this.setClass(normalized);
  }

  async setClass(name) {
    if (!this.raw) return;
    this.activeClass = name;
    const clsIdx = this.raw.classes?.findIndex(c => c.name.toLowerCase() === name.toLowerCase()) ?? -1;
    const startNode = clsIdx >= 0
      ? this._nodes.find(n => Array.isArray(this.raw.nodes[n.key]?.classStartIndex) && this.raw.nodes[n.key].classStartIndex.includes(clsIdx))
      : null;
    const nextStartKey = startNode ? startNode.key : null;
    if (this.graph.activeStartKey && this.graph.activeStartKey !== nextStartKey && this.graph.selected.size > 0) {
      this.graph.clearSelection();
      this.onSelectionChange?.();
    }
    this.graph.setActiveStart(nextStartKey);
    this._activeStartNode = startNode || null;

    if (this.atlases) {
      try {
        const art = await loadAtlas(`background-${name.toLowerCase()}`);
        this.art = { ...art, frame: art.frames[`class${name}:Class0`]?.frame || null };
      } catch {
        this.art = null;
      }
    }
    this.setAscendancy('');
  }

  // Węzły wybranej ascendancji przenosimy do środka, pozostałe ukrywamy.
  setAscendancy(id) {
    this.asc = id;
    const mine = [];
    for (const n of Object.values(this.graph.nodes)) {
      const own = this.raw.nodes[n.key]?.ascendancyId;
      [n.x, n.y] = this.home.get(n.key);
      n.hidden = n.key === 'root' || (own && own !== id);
      if (own && own === id) mine.push(n);
    }
    if (mine.length) {
      const mid = k => (Math.min(...mine.map(n => n[k])) + Math.max(...mine.map(n => n[k]))) / 2;
      const cx = mid('x'), cy = mid('y');
      mine.forEach(n => { n.x -= cx; n.y -= cy; });
    }
    this._buildEdgeCache();
    this.requestDraw();
  }

  fitToBounds() {
    this.scale = Math.max(0.05, this.canvas.height / 8500);
    this.tx = this.canvas.width / 2;
    this.ty = this.canvas.height / 2;
    this.requestDraw();
  }
  resetView() { this.fitToBounds(); }

  zoomBy(factor) {
    const cx = this.canvas.width / 2;
    const cy = this.canvas.height / 2;
    const worldBefore = this.screenToWorld(cx, cy);
    this.scale = Math.min(Math.max(this.scale * factor, 0.02), 2);
    const worldAfter = this.screenToWorld(cx, cy);
    this.tx += (worldBefore.x - worldAfter.x) * this.scale;
    this.ty += (worldBefore.y - worldAfter.y) * this.scale;
    this.requestDraw();
  }

  _drawSpriteFrame(at, f, x, y, size) {
    if (!at || !f) return;
    const w = size || f.w / at.scale, h = size || f.h / at.scale;
    this.ctx.drawImage(at.img, f.x, f.y, f.w, f.h, x - w / 2, y - h / 2, w, h);
  }

  _drawImpl() {
    if (!this.raw) return;
    const c = this.ctx, sel = this.graph.selected;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = '#000';
    c.fillRect(0, 0, this.canvas.width, this.canvas.height);
    c.setTransform(this.scale, 0, 0, this.scale, this.tx, this.ty);
    const v = this.viewportWorld();
    const vl = v.l, vr = v.r, vt = v.t, vb = v.b;

    const mPad = 450;
    const atMAct = this.atlases?.[4], atMDis = this.atlases?.[5];
    for (let i = 0; i < this._masteryNodes.length; i++) {
      const n = this._masteryNodes[i];
      if (n.hidden || n.x < vl - mPad || n.x > vr + mPad || n.y < vt - mPad || n.y > vb + mPad) continue;
      if (atMAct && atMDis) {
        if (sel.has(n.key)) {
          this._drawSpriteFrame(atMAct, n._mAct, n.x, n.y);
        } else {
          this._drawSpriteFrame(atMDis, n._mInact, n.x, n.y);
          this._drawSpriteFrame(atMDis, n._mDis, n.x, n.y);
        }
      } else {
        c.drawImage(sel.has(n.key) ? this._glowActive : this._glowIdle, n.x - 180, n.y - 180, 360, 360);
      }
    }

    this.drawEdges(c, '', v);
    if (vl < 1350 && vr > -1350 && vt < 1350 && vb > -1350) {
      if (this.atlases && this.art?.frame) {
        this._drawSpriteFrame(this.art, this.art.frame, 0, 0, 2650);
        const atGroup = this.atlases[3];
        this._drawSpriteFrame(atGroup, atGroup.frames['startNode:MainCircle']?.frame, 0, 0);
      } else {
        this.drawStartCircle(c);
      }
      if (this._activeStartNode) {
        const sn = this._activeStartNode;
        c.beginPath();
        c.arc(sn.x, sn.y, 76, 0, Math.PI * 2);
        c.fillStyle = 'rgba(238, 213, 146, 0.25)';
        c.fill();
        c.beginPath();
        c.arc(sn.x, sn.y, 50, 0, Math.PI * 2);
        c.fillStyle = '#1b1710';
        c.fill();
        c.lineWidth = Math.max(8, 2 / this.scale);
        c.strokeStyle = '#eed592';
        c.stroke();
      }
    }

    if (this.asc) {
      c.fillStyle = 'rgba(0,0,0,.65)';
      c.beginPath(); c.arc(0, 0, 1300, 0, Math.PI * 2); c.fill();
      this.drawEdges(c, this.asc, v);
    }
    for (let i = 0; i < this._skillNodes.length; i++) {
      const n = this._skillNodes[i];
      if (!n.hidden && n.x > vl - 150 && n.x < vr + 150 && n.y > vt - 150 && n.y < vb + 150) {
        this.drawSkill(n);
      }
    }
  }

  drawStartCircle(c) {
    c.save();
    const grad = c.createRadialGradient(0, 0, 120, 0, 0, 1150);
    grad.addColorStop(0, 'rgba(32, 28, 20, 0.85)');
    grad.addColorStop(0.65, 'rgba(18, 16, 12, 0.55)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    c.fillStyle = grad;
    c.beginPath();
    c.arc(0, 0, 1150, 0, Math.PI * 2);
    c.fill();

    c.strokeStyle = 'rgba(120, 102, 68, 0.35)';
    c.lineWidth = Math.max(8, 1.2 / this.scale);
    for (const r of [680, 960]) {
      c.beginPath();
      c.arc(0, 0, r, 0, Math.PI * 2);
      c.stroke();
    }
    c.restore();
  }

  drawEdges(c, ascId, v) {
    const sel = this.graph.selected;
    const startK = this.graph.activeStartKey;
    const isEdgeOn = (f, t) => sel.size > 0 && (sel.has(f) || f === startK) && (sel.has(t) || t === startK) && (sel.has(f) || sel.has(t));
    const vl = v.l, vr = v.r, vt = v.t, vb = v.b;
    c.lineCap = 'round';

    // Jedno grupowe rysowanie wszystkich nieaktywnych krawędzi naraz.
    c.beginPath();
    for (let i = 0; i < this._edgeCache.length; i++) {
      const item = this._edgeCache[i];
      if (item.ascId !== ascId) continue;
      if (item.maxX < vl || item.minX > vr || item.maxY < vt || item.minY > vb) continue;
      if (isEdgeOn(item.e.from, item.e.to)) continue;
      if (item.arc) {
        const arc = item.arc;
        c.moveTo(item.a.x, item.a.y);
        c.arc(arc.x, arc.y, arc.r, arc.s, arc.t, arc.ccw);
      } else {
        c.moveTo(item.a.x, item.a.y);
        c.lineTo(item.b.x, item.b.y);
      }
    }
    c.strokeStyle = '#3f3d35';
    c.lineWidth = Math.max(7, 1 / this.scale);
    c.stroke();

    if (!sel.size) return;

    // Aktywne ścieżki: dwie szybkie warstwy bez kosztownego shadowBlur.
    c.beginPath();
    let hasActive = false;
    for (let i = 0; i < this._edgeCache.length; i++) {
      const item = this._edgeCache[i];
      if (item.ascId !== ascId) continue;
      if (item.maxX < vl || item.minX > vr || item.maxY < vt || item.minY > vb) continue;
      if (!isEdgeOn(item.e.from, item.e.to)) continue;
      hasActive = true;
      if (item.arc) {
        const arc = item.arc;
        c.moveTo(item.a.x, item.a.y);
        c.arc(arc.x, arc.y, arc.r, arc.s, arc.t, arc.ccw);
      } else {
        c.moveTo(item.a.x, item.a.y);
        c.lineTo(item.b.x, item.b.y);
      }
    }
    if (!hasActive) return;
    const activeW = Math.max(14, 1 / this.scale);
    c.strokeStyle = 'rgba(238, 213, 146, 0.25)';
    c.lineWidth = activeW * 2.1;
    c.stroke();
    c.strokeStyle = '#eed592';
    c.lineWidth = activeW;
    c.stroke();
  }

  drawSkill(n) {
    const c = this.ctx;
    if (this.atlases) {
      if (n._isAscStart) {
        this._drawSpriteFrame(this.atlases[2], n._fAscStart, n.x, n.y);
        return;
      }
      const s = this.graph.selected.has(n.key) ? 'a'
        : (n.key === this.hoveredKey || this.graph.canAllocate(n.key)) ? 'c' : 'u';
      if (s === 'a') {
        c.beginPath();
        c.arc(n.x, n.y, n._baseR * 1.65, 0, Math.PI * 2);
        c.fillStyle = 'rgba(238, 213, 146, 0.22)';
        c.fill();
      }
      if (n._iconA || n._iconU) {
        this._drawSpriteFrame(s === 'a' ? this.atlases[0] : this.atlases[1], s === 'a' ? n._iconA : n._iconU, n.x, n.y);
      }
      const ff = s === 'a' ? n._frameA : s === 'c' ? n._frameC : n._frameU;
      this._drawSpriteFrame(this.atlases[2], ff, n.x, n.y);
      if (n.key === this.focusedKey) {
        c.strokeStyle = '#fff';
        c.lineWidth = 3 / this.scale;
        c.beginPath();
        c.arc(n.x, n.y, 90, 0, Math.PI * 2);
        c.stroke();
      }
      return;
    }

    const s = this.graph.selected.has(n.key) ? 'a'
      : (n.key === this.hoveredKey || this.graph.canAllocate(n.key)) ? 'c' : 'u';
    const kind = n._kind;
    const baseR = n._baseR;
    const r = Math.max(baseR, (kind === 'keystone' ? 5 : kind === 'notable' ? 3.5 : 2.3) / this.scale);
    const accent = n._accent;
    const hovered = n.key === this.hoveredKey;

    if (s === 'a') {
      c.beginPath();
      c.arc(n.x, n.y, r * 1.55, 0, Math.PI * 2);
      c.fillStyle = 'rgba(238, 213, 146, 0.22)';
      c.fill();
    }

    const stroke = hovered ? '#ffffff' : s === 'a' ? '#eed592' : s === 'c' ? '#a68c55' : '#585042';
    const lw = Math.max(s === 'a' ? 7 : 4.5, (s === 'a' ? 1.5 : 1) / this.scale);

    if (kind === 'jewel') {
      c.beginPath();
      c.moveTo(n.x, n.y - r);
      c.lineTo(n.x + r, n.y);
      c.lineTo(n.x, n.y + r);
      c.lineTo(n.x - r, n.y);
      c.closePath();
      c.fillStyle = s === 'a' ? '#1a2742' : '#0b0e14';
      c.fill();
      c.lineWidth = lw;
      c.strokeStyle = stroke;
      c.stroke();

      c.beginPath();
      const ir = r * 0.45;
      c.moveTo(n.x, n.y - ir);
      c.lineTo(n.x + ir, n.y);
      c.lineTo(n.x, n.y + ir);
      c.lineTo(n.x - ir, n.y);
      c.closePath();
      c.fillStyle = s === 'a' ? accent : 'rgba(96, 165, 250, 0.25)';
      c.fill();
    } else {
      c.beginPath();
      c.arc(n.x, n.y, r, 0, Math.PI * 2);
      c.fillStyle = s === 'a' ? '#1b1710' : '#0c0d11';
      c.fill();
      c.lineWidth = lw;
      c.strokeStyle = stroke;
      c.stroke();

      if (kind === 'notable' || kind === 'keystone') {
        c.beginPath();
        c.arc(n.x, n.y, r * 0.74, 0, Math.PI * 2);
        c.lineWidth = lw * 0.65;
        c.strokeStyle = s === 'a' ? 'rgba(238, 213, 146, 0.7)' : 'rgba(130, 118, 92, 0.4)';
        c.stroke();
      }

      c.beginPath();
      c.arc(n.x, n.y, r * (s === 'a' ? 0.52 : 0.38), 0, Math.PI * 2);
      c.fillStyle = s === 'a' ? accent : s === 'c' ? 'rgba(212, 175, 90, 0.45)' : 'rgba(130, 120, 100, 0.28)';
      c.fill();
    }

    if (n.key === this.focusedKey) {
      c.strokeStyle = '#fff';
      c.lineWidth = 3 / this.scale;
      c.beginPath();
      c.arc(n.x, n.y, r + 24, 0, Math.PI * 2);
      c.stroke();
    }
  }

  hitTest(sx, sy) {
    const p = this.screenToWorld(sx, sy);
    let best = null, dist = Math.max(60, 8 / this.scale);
    const list = this._nodes || Object.values(this.graph.nodes);
    for (let i = 0; i < list.length; i++) {
      const n = list[i];
      if (n.hidden) continue;
      if (Math.abs(n.x - p.x) >= dist || Math.abs(n.y - p.y) >= dist) continue;
      const d = Math.hypot(n.x - p.x, n.y - p.y);
      if (d < dist) { best = n.key; dist = d; }
    }
    return best;
  }

  // Poprawka: przeciągnięcie widoku nie może zaznaczać węzła.
  onMouseDown(e) { this.down = [e.clientX, e.clientY]; super.onMouseDown(e); }
  onMouseUp(e) {
    const click = this.isDragging && this.down && Math.hypot(e.clientX - this.down[0], e.clientY - this.down[1]) < 5;
    this.isDragging = false;
    if (!click) return;
    const r = this.canvas.getBoundingClientRect();
    const hit = this.hitTest(e.clientX - r.left, e.clientY - r.top);
    if (!hit) return;
    this.graph.togglePath(hit);
    this.onSelectionChange?.();
    this.requestDraw();
  }
}


/* ===== main ===== */

const NORMALIZED_URL = 'data/data.normalized.json';
const RAW_URL = 'data/data.json';
const ASSET_BASE = 'assets';

let graph, renderer;
let rawData = null;
let ui = {};

const el = id => document.getElementById(id);

const I18N = {
  pl: {
    zoomHint: 'Ctrl + Kółko myszy = Zoom',
    zoomIn: 'Powiększ (+)', zoomOut: 'Pomniejsz (-)', center: 'Wyśrodkuj widok', fullscreen: 'Pełny ekran',
    pasteBtn: 'Wklej kod', pastePrompt: 'Wklej kod buildu lub cały link (?b=...):', invalidCode: 'Nieprawidłowy kod lub link buildu.',
    summaryTitle: 'Podsumowanie buildu', points: 'Punkty:', level: 'Poziom:', clear: 'Wyczyść',
    copyLink: 'Kopiuj link', copyCode: 'Kopiuj kod', copiedLink: 'Skopiowano link!', copiedCode: 'Skopiowano kod!',
    questPts: 'z zadań', noStats: 'Brak modyfikatorów liczbowych'
  },
  en: {
    zoomHint: 'Ctrl + Scroll to Zoom',
    zoomIn: 'Zoom In (+)', zoomOut: 'Zoom Out (-)', center: 'Center View', fullscreen: 'Fullscreen',
    pasteBtn: 'Paste code', pastePrompt: 'Paste build code or full link (?b=...):', invalidCode: 'Invalid build code or link.',
    summaryTitle: 'Build Summary', points: 'Points:', level: 'Level:', clear: 'Clear',
    copyLink: 'Copy link', copyCode: 'Copy code', copiedLink: 'Link copied!', copiedCode: 'Code copied!',
    questPts: 'from quests', noStats: 'No numeric modifiers'
  },
  de: {
    zoomHint: 'Strg + Scrollen zum Zoomen',
    zoomIn: 'Vergrößern (+)', zoomOut: 'Verkleinern (-)', center: 'Ansicht zentrieren', fullscreen: 'Vollbild',
    pasteBtn: 'Code einfügen', pastePrompt: 'Build-Code oder Link (?b=...) einfügen:', invalidCode: 'Ungültiger Build-Code oder Link.',
    summaryTitle: 'Build-Übersicht', points: 'Punkte:', level: 'Stufe:', clear: 'Leeren',
    copyLink: 'Link kopieren', copyCode: 'Code kopieren', copiedLink: 'Link kopiert!', copiedCode: 'Code kopiert!',
    questPts: 'aus Quests', noStats: 'Keine numerischen Modifikatoren'
  },
  fr: {
    zoomHint: 'Ctrl + Molette pour zoomer',
    zoomIn: 'Zoomer (+)', zoomOut: 'Dézoomer (-)', center: 'Centrer la vue', fullscreen: 'Plein écran',
    pasteBtn: 'Coller le code', pastePrompt: 'Collez le code du build ou le lien (?b=...) :', invalidCode: 'Code ou lien de build invalide.',
    summaryTitle: 'Résumé du build', points: 'Points :', level: 'Niveau :', clear: 'Effacer',
    copyLink: 'Copier le lien', copyCode: 'Copier le code', copiedLink: 'Lien copié !', copiedCode: 'Code copié !',
    questPts: 'des quêtes', noStats: 'Aucun modificateur numérique'
  },
  es: {
    zoomHint: 'Ctrl + Rueda para hacer zoom',
    zoomIn: 'Acercar (+)', zoomOut: 'Alejar (-)', center: 'Centrar vista', fullscreen: 'Pantalla completa',
    pasteBtn: 'Pegar código', pastePrompt: 'Pega el código de la build o el enlace (?b=...):', invalidCode: 'Código o enlace de build no válido.',
    summaryTitle: 'Resumen del build', points: 'Puntos:', level: 'Nivel:', clear: 'Limpiar',
    copyLink: 'Copiar enlace', copyCode: 'Copiar código', copiedLink: '¡Enlace copiado!', copiedCode: '¡Código copiado!',
    questPts: 'de misiones', noStats: 'Sin modificadores numéricos'
  }
};

let currentLang = 'pl';
const t = (key) => (I18N[currentLang] && I18N[currentLang][key]) || I18N.pl[key] || key;

function setLanguage(lang) {
  if (!I18N[lang]) lang = 'pl';
  currentLang = lang;
  document.documentElement.lang = lang;
  try { localStorage.setItem('poe2_lang', lang); } catch {}
  document.querySelectorAll('.lang-btn').forEach(b => b.classList.toggle('active', b.dataset.lang === lang));
  if (el('zoom-hint')) el('zoom-hint').textContent = t('zoomHint');
  if (el('btn-zoom-in')) el('btn-zoom-in').title = t('zoomIn');
  if (el('btn-zoom-out')) el('btn-zoom-out').title = t('zoomOut');
  if (el('btn-center')) el('btn-center').title = t('center');
  if (el('btn-fullscreen')) el('btn-fullscreen').title = t('fullscreen');
  if (el('hud-paste-btn')) el('hud-paste-btn').textContent = t('pasteBtn');
  if (el('hud-clear-btn')) el('hud-clear-btn').textContent = t('clear');
  if (el('hud-copy-link')) el('hud-copy-link').textContent = t('copyLink');
  if (el('hud-copy-code')) el('hud-copy-code').textContent = t('copyCode');
  const titleEl = document.querySelector('.hud-summary-title');
  if (titleEl) titleEl.textContent = t('summaryTitle');
  const metaSpans = document.querySelectorAll('.hud-summary-meta > span');
  if (metaSpans.length >= 3) {
    metaSpans[0].innerHTML = `${escapeHtml(t('points'))} <strong id="hud-points">${graph ? graph.selected.size : 0}</strong>`;
    metaSpans[2].innerHTML = `${escapeHtml(t('level'))} <strong id="hud-level">1</strong>`;
  }
  if (graph) renderHudSummary();
}

async function loadSnapshot() {
  const status = el('status');
  try {
    let raw;
    if (typeof window !== 'undefined' && window.__POE2_RAW_DATA__) {
      raw = window.__POE2_RAW_DATA__;
    } else if (typeof window !== 'undefined' && document.getElementById('poe2-raw-data')) {
      raw = JSON.parse(atob(document.getElementById('poe2-raw-data').textContent));
    } else {
      const res = await fetch(RAW_URL, { cache: 'no-cache' });
      if (!res.ok) throw new Error('snapshot niedostępny');
      raw = await res.json();
    }
    const snapshot = normalize(raw);
    status.textContent = `Wczytano dane: ${snapshot.meta.nodeCount} wezlow, ${snapshot.meta.edgeCount} krawedzi, ostrzezen: ${snapshot.meta.warningCount}`;
    status.className = snapshot.meta.warningCount ? 'warn' : 'ok';
    return { snapshot, raw };
  } catch (err) {
    status.textContent = 'BŁĄD: ' + err.message;
    status.className = 'error';
    throw err;
  }
}

async function loadAssets() {
  const loadImg = (name) => {
    const img = new Image();
    img.src = `${ASSET_BASE}/${name}`;
    return new Promise((resolve, reject) => {
      img.onload = () => resolve({ name, img });
      img.onerror = () => reject(new Error(`Nie można załadować ${name}`));
    });
  };
  const loadJson = (name) => {
    return fetch(`${ASSET_BASE}/${name}`, { cache: 'no-cache' })
      .then(r => { if (!r.ok) throw new Error(`Nie można załadować ${name}`); return r.json(); });
  };

  const [skillsImg, frameImg, lineImg, skillsJson, frameJson, lineJson] = await Promise.all([
    loadImg('skills.webp'),
    loadImg('frame.webp'),
    loadImg('line.webp'),
    loadJson('skills.json'),
    loadJson('frame.json'),
    loadJson('line.json')
  ]);

  return {
    images: { skills: skillsImg.img, frame: frameImg.img, line: lineImg.img },
    skills: skillsJson.frames || {},
    frame: frameJson.frames || {},
    line: lineJson.frames || {}
  };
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
  el('btn-zoom-in').addEventListener('click', () => renderer.zoomBy(1.25));
  el('btn-zoom-out').addEventListener('click', () => renderer.zoomBy(0.8));
  el('btn-center').addEventListener('click', () => renderer.fitToBounds());
  el('btn-fullscreen').addEventListener('click', () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Tab' && !['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement?.tagName)) {
      e.preventDefault();
      document.body.classList.toggle('ui-open');
      renderer.setSize(el('tree-canvas').clientWidth, el('tree-canvas').clientHeight);
      renderer.draw();
    }
  });
  el('btn-export').addEventListener('click', exportSelection);
  el('btn-import').addEventListener('click', () => el('file-import').click());
  el('file-import').addEventListener('change', handleImport);
  el('btn-clear').addEventListener('click', clearSelection);
  el('hud-clear-btn').addEventListener('click', clearSelection);
  el('hud-copy-link').addEventListener('click', () => copyText(getShareUrl(), el('hud-copy-link'), t('copiedLink')));
  el('hud-copy-code').addEventListener('click', () => copyText(encodeBuild(renderer.activeClass || 'Monk', [...graph.selected]), el('hud-copy-code'), t('copiedCode')));
  el('hud-paste-btn').addEventListener('click', async () => {
    const input = window.prompt(t('pastePrompt'));
    if (!input || !input.trim()) return;
    const ok = await applyBuildCode(input.trim());
    if (!ok) window.alert(t('invalidCode'));
  });
  document.querySelectorAll('.lang-btn').forEach(btn => {
    btn.addEventListener('click', () => setLanguage(btn.dataset.lang));
  });
  let savedLang = 'pl';
  try { savedLang = localStorage.getItem('poe2_lang') || 'pl'; } catch {}
  setLanguage(savedLang);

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

  // Selektor klasy (panel boczny + HUD) - zmienia tło i punkt startowy.
  const onClassChange = async (className) => {
    if (!className) return;
    if (el('class-select')) el('class-select').value = className.toLowerCase();
    if (el('hud-class-select')) el('hud-class-select').value = className.charAt(0).toUpperCase() + className.slice(1).toLowerCase();
    await renderer.setBackgroundClass(className);
    updateAscendancySelect(className);
    syncBuildUrl();
  };

  // Wypełnia selektory ascendacji dla wybranej klasy i pokazuje/ukrywa je.
  function updateAscendancySelect(className) {
    const ascSelect = el('asc-select');
    const hudAscSelect = el('hud-asc-select');
    if (!ascSelect || !hudAscSelect) return;

    if (!rawData) {
      ascSelect.style.display = 'none';
      hudAscSelect.style.display = 'none';
      return;
    }

    const cls = rawData.classes?.find(c => c.name.toLowerCase() === className.toLowerCase());
    const ascs = (cls?.ascendancies || []).filter(a => a && a.name);

    if (!ascs.length) {
      ascSelect.style.display = 'none';
      hudAscSelect.style.display = 'none';
      renderer.setAscendancy('');
      return;
    }

    const prevValue = ascSelect.value;
    ascSelect.innerHTML = '<option value="">— brak ascendancji —</option>';
    hudAscSelect.innerHTML = '<option value="">— brak —</option>';

    for (const a of ascs) {
      const opt = document.createElement('option');
      opt.value = a.id;
      opt.textContent = a.name;
      ascSelect.appendChild(opt);

      const optHud = document.createElement('option');
      optHud.value = a.id;
      optHud.textContent = a.name;
      hudAscSelect.appendChild(optHud);
    }

    ascSelect.style.display = 'block';
    hudAscSelect.style.display = 'block';

    // Przywróć poprzedni wybór jeśli dalej dostępny,否则 wybierz pierwszy lub wyczyść.
    if (prevValue && ascs.some(a => a.id === prevValue)) {
      ascSelect.value = prevValue;
      hudAscSelect.value = prevValue;
      onAscendancyChange(prevValue);
    } else {
      ascSelect.value = '';
      hudAscSelect.value = '';
      renderer.setAscendancy('');
    }
  }

  const onAscendancyChange = (ascId) => {
    renderer.setAscendancy(ascId || '');
    syncBuildUrl();
  };
  el('class-select').addEventListener('change', e => onClassChange(e.target.value));
  el('hud-class-select').addEventListener('change', e => onClassChange(e.target.value));
  el('asc-select').addEventListener('change', e => onAscendancyChange(e.target.value));
  el('hud-asc-select').addEventListener('change', e => onAscendancyChange(e.target.value));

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
  return String(s == null ? '' : s)
    .replace(/\[|\]/g, '')
    .replace(/\|/g, ' → ')
    .trim();
}

function hideDetails() {
  ui.emptyDetails.style.display = 'block';
  ui.detailContent.style.display = 'none';
}

function aggregateStats(keys, graphObj) {
  const groups = new Map();
  for (const k of keys) {
    const n = graphObj.getNode(k);
    if (!n || !n.stats) continue;
    for (const rawStat of n.stats) {
      const clean = cleanupStat(rawStat);
      if (!clean) continue;
      // Pomija linie opisowe w nawiasach typu "(...)" na osobnych wierszach? Nie, zostawiamy treść, ale grupujemy liczby.
      const nums = [];
      const tpl = clean.replace(/[+-]?\d+(?:\.\d+)?/g, (m) => {
        nums.push(parseFloat(m));
        return `{${nums.length - 1}}`;
      });
      const existing = groups.get(tpl);
      if (existing) {
        existing.count++;
        for (let i = 0; i < nums.length; i++) {
          existing.sums[i] = (existing.sums[i] || 0) + nums[i];
        }
      } else {
        groups.set(tpl, { tpl, sums: nums, count: 1, hasPlus: /^\+/.test(clean) });
      }
    }
  }
  const formatNum = (v) => {
    const rounded = Math.round(v * 100) / 100;
    return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2).replace(/\.?0+$/, '');
  };
  return [...groups.values()]
    .sort((a, b) => b.sums.length - a.sums.length || b.count - a.count || a.tpl.localeCompare(b.tpl))
    .map(g => {
      if (!g.sums.length) {
        return escapeHtml(g.tpl) + (g.count > 1 ? ` <span class="hud-stat-num">×${g.count}</span>` : '');
      }
      let idx = 0;
      const html = escapeHtml(g.tpl).replace(/\{(\d+)\}/g, () => {
        const val = g.sums[idx++];
        const txt = formatNum(val);
        return `<span class="hud-stat-num">${txt}</span>`;
      });
      return html;
    });
}

function renderHudSummary() {
  const box = el('hud-summary');
  if (!box) return;
  const pts = graph.selected.size;
  if (!pts) {
    box.style.display = 'none';
    return;
  }
  box.style.display = 'flex';
  el('hud-points').textContent = pts;
  el('hud-level').textContent = pts <= 99 ? String(pts + 1) : `100 (+${pts - 99} ${t('questPts')})`;
  const lines = aggregateStats([...graph.selected], graph);
  el('hud-stats-list').innerHTML = lines.length
    ? lines.map(l => `<li>${l}</li>`).join('')
    : `<li style="color:#94a3b8">${escapeHtml(t('noStats'))}</li>`;
}

function encodeBuild(className, keys) {
  const cls = (className || 'Monk').trim();
  const encodedKeys = keys.map(k => (/^\d+$/.test(k) ? Number(k).toString(36) : '_' + encodeURIComponent(k)));
  const raw = [cls, ...encodedKeys].join('.');
  return btoa(raw).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decodeBuild(input) {
  let code = String(input || '').trim();
  if (!code) return null;
  const match = code.match(/[?&#]b=([^&#\s]+)/) || code.match(/^b=([^&#\s]+)/);
  if (match) code = decodeURIComponent(match[1]);
  const b64 = code.replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '==='.slice((b64.length + 3) % 4);
  const raw = atob(padded);
  const parts = raw.split('.');
  if (!parts.length || !parts[0]) return null;
  const className = parts[0];
  const keys = parts.slice(1).filter(Boolean).map(p => (
    p.startsWith('_') ? decodeURIComponent(p.slice(1)) : String(parseInt(p, 36))
  ));
  return { className, keys };
}

function getShareUrl() {
  const code = encodeBuild(renderer.activeClass || 'Monk', [...graph.selected]);
  try {
    const url = new URL(window.location.href);
    if (graph.selected.size > 0) url.searchParams.set('b', code);
    else url.searchParams.delete('b');
    return url.toString();
  } catch {
    return `${window.location.pathname}?b=${code}`;
  }
}

function syncBuildUrl() {
  try {
    const url = new URL(window.location.href);
    if (graph.selected.size > 0) {
      url.searchParams.set('b', encodeBuild(renderer.activeClass || 'Monk', [...graph.selected]));
    } else {
      url.searchParams.delete('b');
    }
    window.history.replaceState(null, '', url.toString());
  } catch {
    // Ignoruj w środowiskach ograniczających replaceState.
  }
}

async function applyBuildCode(input) {
  let parsed;
  try {
    parsed = decodeBuild(input);
  } catch {
    return false;
  }
  if (!parsed) return false;
  if (parsed.className) {
    if (el('class-select')) el('class-select').value = parsed.className.toLowerCase();
    if (el('hud-class-select')) el('hud-class-select').value = parsed.className.charAt(0).toUpperCase() + parsed.className.slice(1).toLowerCase();
    await renderer.setBackgroundClass(parsed.className);
  }
  graph.clearSelection();
  for (const k of parsed.keys) {
    if (graph.getNode(k)) graph.selected.add(k);
  }
  graph.selectionChanged();
  renderSelection();
  return true;
}

async function copyText(text, btn, feedback) {
  const orig = btn.textContent;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      throw new Error('no clipboard API');
    }
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'position:fixed;opacity:0;';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand?.('copy');
    ta.remove();
    if (!ok) {
      window.prompt('Skopiuj ręcznie:', text);
      return;
    }
  }
  btn.textContent = feedback;
  setTimeout(() => { btn.textContent = orig; }, 1800);
}

function renderSelection() {
  updateCounter();
  renderer.selectedKeys = new Set(graph.selected);
  renderer.draw();
  renderHudSummary();
  syncBuildUrl();
  if (graph.selected.size) {
    renderSelectionSummary();
  } else {
    if (renderer.hoveredKey) showDetails(renderer.hoveredKey); else hideDetails();
  }
}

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
  const { snapshot, raw } = await loadSnapshot();
  rawData = raw;
  showSchemaWarnings(snapshot);
  graph = new SkillGraph(snapshot);

  renderer = new OfficialRenderer(el('tree-canvas'), graph);
  renderer.onSelectionChange = renderSelection;
  renderer.setSize(el('tree-canvas').clientWidth, el('tree-canvas').clientHeight);

  try {
    await renderer.load(raw);
  } catch (err) {
    console.warn('Nie można załadować assetów (tryb fallback):', err.message);
    renderer.fitToBounds();
  }

  window.addEventListener('resize', () => {
    renderer.setSize(el('tree-canvas').clientWidth, el('tree-canvas').clientHeight);
    renderer.draw();
  });

  window.__poe = { graph, renderer, encodeBuild, decodeBuild };
  initUI();

  const urlParams = new URLSearchParams(window.location.search);
  const hashCode = window.location.hash.match(/b=([^&]+)/)?.[1];
  const initialBuild = urlParams.get('b') || (hashCode ? decodeURIComponent(hashCode) : '');
  if (initialBuild) {
    await applyBuildCode(initialBuild);
  }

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

