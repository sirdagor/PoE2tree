import { normalize } from './core/normalizer.mjs';
import { SkillGraph } from './core/graph.mjs';
import { Renderer as OfficialRenderer } from './ui/renderer.mjs';

const NORMALIZED_URL = '../data/data.normalized.json';
const RAW_URL = '../data/data.json';
const ASSET_BASE = '../assets';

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
  renderer = new OfficialRenderer(el('tree-canvas'), graph);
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
