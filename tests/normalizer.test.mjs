// Testy jednostkowe warstwy normalizacji (parser/adapter schematu).
// Uruchomienie w node:  node tests/normalizer.test.mjs
// W przeglądarce: importowane przez tests/unit_tests.html

import { normalize, diffSnapshots } from '../app/core/normalizer.mjs';
import { SkillGraph } from '../app/core/graph.mjs';

let passed = 0;
let failed = 0;
const results = [];

function assert(cond, msg) {
  const ok = !!cond;
  if (ok) passed++; else failed++;
  results.push({ ok, msg });
  if (!ok) console.log('FAIL:', msg);
}

function fragment() {
  // Fragment zaprojektowany ręcznie na wzorzec prawdziwego data.json z repo GGG.
  return {
    tree: 'Default',
    nodes: {
      root: { group: 0, orbit: 0, orbitIndex: 0, out: ['n1', 'n2'], in: [] },
      n1: {
        id: 'passive_life_1', skill: 1001, name: 'Life Node', icon: 'Art/2DArt/SkillIcons/passives/life.png',
        stats: ['+40 to maximum Life'], group: 5, orbit: 1, orbitIndex: 0, x: 100, y: 200,
        isNotable: true, out: [], in: ['root'],
        connections: [{ to: 'n2', orbit: 2, orbitX: 150, orbitY: 250 }]
      },
      n2: {
        skill: 1002, name: 'Keystone Example', group: 5, orbit: 1, orbitIndex: 1,
        x: 150, y: 250, isKeystone: true, stats: [], out: [], in: ['root'],
        connections: []
      },
      n3: {
        id: 'jewel_socket_1', skill: 1003, name: 'Jewel Socket', group: 10, orbit: 0, orbitIndex: 0,
        x: 300, y: 300, isJewelSocket: true, stats: [], out: [], in: []
      },
      // węzeł z nieznanym kluczem — adapter ma ostrzec, nie wywalić aplikacji
      n4: {
        id: 'weird', skill: 1004, name: 'Weird Node', group: 99, orbit: 0, orbitIndex: 0,
        x: 0, y: 0, stats: [], out: [], in: [],
        future_field: 'should produce a warning'
      },
      // połączenie do nieistniejącego celu — walidacja grafu
      n5: {
        skill: 1005, group: 99, orbit: 0, orbitIndex: 0,
        x: 10, y: 10, stats: [], out: ['ghost'], in: [],
        connections: [{ to: 'ghost', orbit: 1, orbitX: 0, orbitY: 0 }]
      }
    },
    classes: [{ name: 'Marauder', base_str: 15, base_dex: 7, base_int: 7, ascendancies: [] }],
    groups: { '5': { x: 100, y: 200, orbits: [1, 2], nodes: ['n1', 'n2'] } },
    jewelSlots: [1003],
    skillOverrides: {},
    min_x: -1000, min_y: -1000, max_x: 1000, max_y: 1000
  };
}

const snap = normalize(fragment());

// 1.基本owa struktura wyjścia
assert(snap.nodeCount === 6, 'nodeCount = 6 (root + 5 węzłów)');
assert(Array.isArray(snap.edges), 'edges to tablica');
assert(typeof snap.meta === 'object' && Array.isArray(snap.meta.warnings), 'meta z listą ostrzeżeń');
assert(snap.meta.warningCount > 0, 'wygenerowano ostrzeżenia (nieznany klucz + nieistniejący cel)');

// 2. Każdy węzeł ma spójny schemat z fallbackami
for (const [key, n] of Object.entries(snap.nodes)) {
  assert(typeof n.key === 'string' && n.key.length > 0, `węzeł ma klucz grafu: ${key}`);
  assert(typeof n.name === 'string' && n.name.length > 0, `węzeł ma nazwę: ${key}`);
  assert(Array.isArray(n.stats), `stats tablica: ${key}`);
  assert(Array.isArray(n.out), `out tablica: ${key}`);
  assert(Array.isArray(n.in), `in tablica: ${key}`);
  assert(Array.isArray(n.connections), `connections tablica: ${key}`);
  assert(typeof n.type === 'string' && n.type.length > 0, `type ustawione: ${key}`);
  assert(typeof n.flags === 'object', `flags obiekt: ${key}`);
  assert(typeof n.x === 'number' && typeof n.y === 'number', `współrzędne liczby: ${key}`);
}

// 3. Klasyfikacja typów z prawdziwych flag data.json
assert(snap.nodes.n1.type === 'notable', 'flaga isNotable -> type notable');
assert(snap.nodes.n2.type === 'keystone', 'flaga isKeystone -> type keystone');
assert(snap.nodes.n3.type === 'jewel', 'flaga isJewelSocket -> type jewel');
assert(snap.nodes.root.type === 'classStart', 'grupa 0 -> type classStart');
assert(snap.nodes.n4.type === 'normal', 'brak flag -> type normal');

// 4. Rozbicie pol: id z pola danych, klucz grafu ze słownika
assert(snap.nodes.n1.id === 'passive_life_1', 'id z pola danych');
assert(snap.nodes.n1.key === 'n1', 'klucz grafu ze słownika');
assert(snap.nodes.root.id === 'root', 'węzeł bez pola id dostaje fallback klucza');

// 5. Ostrzeżenia: nieznany klucz i nieistniejący cel połączenia
const msgs = snap.meta.warnings.join(' | ');
assert(msgs.includes('future_field'), 'ostrzeżenie o nieznanym kluczu w węźle');
assert(msgs.includes('ghost'), 'ostrzeżenie o nieistniejącym celu krawędzi');
assert(!snap.edges.some(e => e.to === 'ghost'), 'krawędź do nieistniejącego celu została odrzucona');
assert(snap.edges.some(e => e.from === 'n1' && e.to === 'n2'), 'prawidłowa krawędź zachowana');

// 6. skillOverrides uzupełniają nazwy (np. atrybuty)
const snapWithOverride = normalize({ ...fragment(), skillOverrides: { '1005': { id: 'generic_str', skill: 1005, name: 'Strength', stats: ['+5 to Strength'] } } });
assert(snapWithOverride.nodes.n5.name === 'Strength', 'skillOverrides nadpisuje nazwę');

// 7. diffSnapshots: wykrywa dodane/usunięte/zmienione węzły
const snapB = normalize({ ...fragment(), nodes: { ...fragment().nodes, n6: { id: 'new', skill: 2000, name: 'New', group: 1, orbit: 0, orbitIndex: 0, x: 1, y: 1, stats: [], out: [], in: [] } } });
delete snapB.nodes.n3;
const d = diffSnapshots(snap, snapB);
assert(d.added.includes('n6'), 'diff wykrywa dodany węzeł');
assert(d.removed.includes('n3'), 'diff wykrywa usunięty węzeł');
assert(d.addedCount === 1 && d.removedCount === 1 && d.changedCount === 0, 'diff: 1 dodano, 1 usunięto, 0 zmieniono');

// 8. Pełny prawdziwy data.json — normalizacja nie rzuca błędu
async function testReal() {
  try {
    const fs = await import('fs');
    const raw = JSON.parse(fs.readFileSync(new URL('../data/data.json', import.meta.url), 'utf8'));
    const real = normalize(raw);
    assert(real.nodeCount === 5593, 'rzeczywisty data.json: 5593 węzłów');
    assert(real.edgeCount === 5634, 'rzeczywisty data.json: 5634 krawędzi (connections + mastery proximity + notable proximity + class start proximity)');
    assert(Array.isArray(real.meta.warnings), 'rzeczywisty data.json: lista ostrzeżeń');
    assert(real.meta.warningCount === 0, 'rzeczywisty data.json: zero ostrzeżeń (out/connections rozbieżność usunięta jako fałszywy alarm)');
    assert(real.bounds.min_x < real.bounds.max_x, 'granice drzewa wyliczone');
    return real;
  } catch (e) {
    assert(false, `rzeczywisty data.json: ${e.message}`);
  }
}

// 9. Węzły mastery mają połączenia (proximity edges dla węzłów bez connections)
async function testMasteryProximity() {
  try {
    const fs = await import('fs');
    const raw = JSON.parse(fs.readFileSync(new URL('../data/data.json', import.meta.url), 'utf8'));
    const real = normalize(raw);
    const masteryNodes = Object.values(real.nodes).filter(n => n.flags.mastery && !n._synthetic);
    const masteryWithEdges = masteryNodes.filter(n => {
      const inc = real.edges.filter(e => e.to === n.key);
      const out = real.edges.filter(e => e.from === n.key);
      return inc.length > 0 || out.length > 0;
    });
    assert(masteryWithEdges.length === masteryNodes.length,
      `wszystkie ${masteryNodes.length} mastery mają połączenia (mają ${masteryWithEdges.length})`);
    return masteryNodes.length;
  } catch (e) {
    assert(false, `mastery proximity: ${e.message}`);
  }
}

// 10. Węzły notable mają połączenia (proximity edges dla węzłów bez connections)
async function testNotableProximity() {
  try {
    const fs = await import('fs');
    const raw = JSON.parse(fs.readFileSync(new URL('../data/data.json', import.meta.url), 'utf8'));
    const real = normalize(raw);
    const notableNodes = Object.values(real.nodes).filter(n => n.flags.notable && !n.flags.mastery && !n._synthetic);
    const notableWithEdges = notableNodes.filter(n => {
      const inc = real.edges.filter(e => e.to === n.key);
      const out = real.edges.filter(e => e.from === n.key);
      return inc.length > 0 || out.length > 0;
    });
    assert(notableWithEdges.length === notableNodes.length,
      `wszystkie ${notableNodes.length} notable mają połączenia (mają ${notableWithEdges.length})`);
    return notableNodes.length;
  } catch (e) {
    assert(false, `notable proximity: ${e.message}`);
  }
}

// 11. Węzły startowe klasy mają połączenia (proximity edges dla class start)
async function testClassStartProximity() {
  try {
    const fs = await import('fs');
    const raw = JSON.parse(fs.readFileSync(new URL('../data/data.json', import.meta.url), 'utf8'));
    const real = normalize(raw);
    const classStartNodes = Object.values(real.nodes).filter(
      n => (n.group === 0 || n.type === 'classStart') && !n._synthetic
    );
    const classStartWithEdges = classStartNodes.filter(n => {
      const inc = real.edges.filter(e => e.to === n.key);
      const out = real.edges.filter(e => e.from === n.key);
      return inc.length > 0 || out.length > 0;
    });
    assert(classStartWithEdges.length === classStartNodes.length,
      `wszystkie ${classStartNodes.length} class start mają połączenia (mają ${classStartWithEdges.length})`);
    return classStartNodes.length;
  } catch (e) {
    assert(false, `class start proximity: ${e.message}`);
  }
}

// 12. Testy SkillGraph: activeStartKey, canAllocate, toggle, findPath oraz flaga synthetic na krawędziach
function testSkillGraphAndSyntheticEdges() {
  const sampleGraphRaw = {
    nodes: {
      startA: { group: 0, classStartIndex: [0], x: 0, y: 0, connections: [{ to: 'p1', orbit: 0, orbitX: 0, orbitY: 0 }] },
      startB: { group: 0, classStartIndex: [1], x: 100, y: 0, connections: [{ to: 'p2', orbit: 0, orbitX: 0, orbitY: 0 }] },
      p1: { group: 1, name: 'Start A Neighbor', x: 20, y: 20, connections: [{ to: 'p3', orbit: 0, orbitX: 0, orbitY: 0 }] },
      p2: { group: 2, name: 'Start B Neighbor', x: 120, y: 20, connections: [] },
      p3: { group: 1, isNotable: true, name: 'Notable A', x: 40, y: 40, connections: [] },
      p4: { group: 1, isNotable: true, name: 'Isolated Notable', x: 50, y: 50, connections: [] }
    }
  };
  const snap = normalize(sampleGraphRaw);
  const realEdge = snap.edges.find(e => e.from === 'startA' && e.to === 'p1');
  const synthEdge = snap.edges.find(e => e.from === 'p4' || e.to === 'p4');
  assert(realEdge && !realEdge.synthetic, 'rzeczywista krawędź z connections nie ma flagi synthetic');
  assert(synthEdge && synthEdge.synthetic === true, 'krawędź proximity ma flagę synthetic: true');

  const g = new SkillGraph(snap);
  assert(g.startKeys().includes('startA') && g.startKeys().includes('startB'), 'startKeys zwraca węzły startowe');
  g.setActiveStart('startA');
  assert(g.canAllocate('p1') === true, 'sąsiad aktywnego startu klasy jest możliwy do alokacji');
  assert(g.canAllocate('p2') === false, 'sąsiad innego startu klasy nie jest podświetlony jako canAllocate');
  assert(g.canAllocate('startA') === false, 'sam punkt startowy nie jest celem alokacji');

  g.toggle('p1');
  assert(g.isSelected('p1') === true, 'toggle zaznacza węzeł p1');
  assert(g.canAllocate('p3') === true, 'po zaznaczeniu p1 sąsiad p3 staje się canAllocate');
  const path = g.findPath('startA', 'p3');
  assert(Array.isArray(path) && path.join('>') === 'startA>p1>p3', 'findPath znajduje najkrótszą ścieżkę startA->p1->p3');

  g.clearSelection();
  g.togglePath('p3');
  assert(g.isSelected('p1') && g.isSelected('p3') && !g.isSelected('startA'), 'togglePath(p3) alokuje całą ścieżkę od startA bez samego startA');
  g.togglePath('p1');
  assert(!g.isSelected('p1') && !g.isSelected('p3'), 'odznaczenie węzła pośredniego p1 odcina i usuwa zależny węzeł p3');
}

testSkillGraphAndSyntheticEdges();

const isNode = typeof process !== 'undefined' && !!process.versions && !!process.versions.node;

export async function runTests() {
  if (isNode) await testReal();
  if (isNode) await testMasteryProximity();
  if (isNode) await testNotableProximity();
  if (isNode) await testClassStartProximity();
  return { passed, failed, results };
}

// node CLI
if (isNode && process.argv[1] && process.argv[1].endsWith('normalizer.test.mjs')) {
  const r = await runTests();
  console.log(`Wyniki testów: ${r.passed} passed, ${r.failed} failed`);
  process.exit(r.failed ? 1 : 0);
}
