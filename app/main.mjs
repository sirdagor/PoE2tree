import { normalize } from './core/normalizer.mjs';
import { SkillGraph } from './core/graph.mjs';
import { OfficialRenderer } from './ui/official.mjs';

const NORMALIZED_URL = '../data/data.normalized.json';
const RAW_URL = '../data/data.json';
const ASSET_BASE = '../assets';

let graph, renderer;
let ui = {};

const el = id => document.getElementById(id);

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
  const onClassChange = (className) => {
    if (!className) return;
    if (el('class-select')) el('class-select').value = className.toLowerCase();
    if (el('hud-class-select')) el('hud-class-select').value = className.charAt(0).toUpperCase() + className.slice(1).toLowerCase();
    renderer.setBackgroundClass(className);
  };
  el('class-select').addEventListener('change', e => onClassChange(e.target.value));
  el('hud-class-select').addEventListener('change', e => onClassChange(e.target.value));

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
  el('hud-level').textContent = pts <= 99 ? String(pts + 1) : `100 (+${pts - 99} z zadań)`;
  const lines = aggregateStats([...graph.selected], graph);
  el('hud-stats-list').innerHTML = lines.length
    ? lines.map(l => `<li>${l}</li>`).join('')
    : '<li style="color:#94a3b8">Brak modyfikatorów liczbowych</li>';
}

function renderSelection() {
  updateCounter();
  renderer.selectedKeys = new Set(graph.selected);
  renderer.draw();
  renderHudSummary();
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

  window.__poe = { graph, renderer };
  initUI();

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
