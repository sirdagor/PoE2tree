// Warstwa normalizacji / adapter schematu dla poe2-skilltree-export.
// Czysty JS (brak DOM) — testowalny w node i w przeglądarce.
//
// Wejście: surowe data.json z repo grindinggear/poe2-skilltree-export
// Wyjście: znormalizowany snapshot ze spójnym schematem, krawędziami grafu,
// metadanymi i listą ostrzeżeń (nie rzuca wyjątków na nieznane klucze).

export const SCHEMA_VERSION = 1;

// Klucze węzła obserwowane w rzeczywistym data.json (rekonesans).
// Każdy klucz spoza tej listy w nowej paczy powoduje OSTRZEŻENIE, nie błąd krytyczny.
export const KNOWN_NODE_KEYS = new Set([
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

export const KNOWN_TOP_LEVEL_KEYS = new Set([
  'tree', 'classes', 'groups', 'nodes', 'skillOverrides', 'jewelSlots',
  'min_x', 'min_y', 'max_x', 'max_y'
]);

export const NORMALIZED_NODE_KEYS = new Set(['key', 'type', 'flags', '_raw']);

export const TYPE_PRIORITY = [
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

export function normalize(raw, options = {}) {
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
export function diffSnapshots(oldSnapshot, newSnapshot) {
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

export default { normalize, diffSnapshots, SCHEMA_VERSION, KNOWN_NODE_KEYS, KNOWN_TOP_LEVEL_KEYS };
