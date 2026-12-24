// Model grafu drzewa umiejętności na warstwie znormalizowanej danych.
// Czysty JS (brak DOM).

export class SkillGraph {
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
    this.activeAscStartKey = null; // klucz punktu startowego wybranej ascendancji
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
    if (target === this.activeStartKey || target === this.activeAscStartKey) return null;

    const rootSet = new Set(this.activeStartKey ? [this.activeStartKey] : this._startKeys);
    if (this.activeAscStartKey) rootSet.add(this.activeAscStartKey);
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
    const roots = this.activeStartKey ? [this.activeStartKey] : [...this._startKeys];
    if (this.activeAscStartKey) roots.push(this.activeAscStartKey);
    const reachable = new Set();
    const queue = [];
    for (const r of roots) {
      if (r === this.activeStartKey || r === this.activeAscStartKey || this.selected.has(r)) {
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
      if (k !== this.activeStartKey && k !== this.activeAscStartKey) this.selected.add(k);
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

  setActiveAscStart(key) {
    this.activeAscStartKey = key || null;
  }

  /** Czy węzeł można obecnie przydzielić (sąsiaduje z wybranym lub ze startem aktywnej klasy/ascendancji). */
  canAllocate(key) {
    if (this.selected.has(key)) return false;
    if (key === this.activeStartKey || key === this.activeAscStartKey) return false;
    if (this.activeAscStartKey && this.adjacency.get(this.activeAscStartKey)?.has(key)) return true;
    if (this.activeStartKey) {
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

export default SkillGraph;
