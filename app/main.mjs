import { normalize } from './core/normalizer.mjs';
import { SkillGraph } from './core/graph.mjs';
import { OfficialRenderer } from './ui/official.mjs';

const NORMALIZED_URL = '../data/data.normalized.json';
const RAW_URL = '../data/data.json';
const ASSET_BASE = '../assets';

let graph, renderer;
let ui = {};

const el = id => document.getElementById(id);

const I18N = {
  pl: {
    zoomHint: 'Ctrl + Kółko myszy = Zoom',
    zoomIn: 'Powiększ (+)', zoomOut: 'Pomniejsz (-)', center: 'Wyśrodkuj widok', fullscreen: 'Pełny ekran',
    pasteBtn: 'Wklej kod', pastePrompt: 'Wklej kod buildu, link (?b=...), kod PoB2 (Copy PoB z poe.ninja) lub JSON:', invalidCode: 'Nieprawidłowy kod, link lub JSON buildu.',
    poeNinjaCors: 'poe.ninja blokuje bezpośrednie pobieranie danych z przeglądarki (CORS / zamknięte API).\n\nAby wczytać tę postać:\n1. Otwórz stronę postaci na poe.ninja\n2. Kliknij "Copy PoB" (lub skopiuj JSON postaci)\n3. Wklej skopiowany kod tutaj w "Wklej kod".',
    summaryTitle: 'Podsumowanie buildu', points: 'Punkty:', level: 'Poziom:', clear: 'Wyczyść',
    copyLink: 'Kopiuj link', copyCode: 'Kopiuj kod', copiedLink: 'Skopiowano link!', copiedCode: 'Skopiowano kod!',
    questPts: 'z zadań', noStats: 'Brak modyfikatorów liczbowych',
    ascNone: '— Ascendancja —', ascLabel: 'Ascendancja:', loadBtn: 'Wczytaj', cancelBtn: 'Anuluj'
  },
  en: {
    zoomHint: 'Ctrl + Scroll to Zoom',
    zoomIn: 'Zoom In (+)', zoomOut: 'Zoom Out (-)', center: 'Center View', fullscreen: 'Fullscreen',
    pasteBtn: 'Paste code', pastePrompt: 'Paste build code, link (?b=...), PoB2 code (Copy PoB from poe.ninja), or JSON:', invalidCode: 'Invalid build code, link, or JSON.',
    poeNinjaCors: 'poe.ninja blocks direct character fetching from browsers (CORS / private API).\n\nTo import this character:\n1. Open the character page on poe.ninja\n2. Click "Copy PoB" (or copy the character JSON)\n3. Paste the copied code here in "Paste code".',
    summaryTitle: 'Build Summary', points: 'Points:', level: 'Level:', clear: 'Clear',
    copyLink: 'Copy link', copyCode: 'Copy code', copiedLink: 'Link copied!', copiedCode: 'Code copied!',
    questPts: 'from quests', noStats: 'No numeric modifiers',
    ascNone: '— Ascendancy —', ascLabel: 'Ascendancy:', loadBtn: 'Load', cancelBtn: 'Cancel'
  },
  de: {
    zoomHint: 'Strg + Scrollen zum Zoomen',
    zoomIn: 'Vergrößern (+)', zoomOut: 'Verkleinern (-)', center: 'Ansicht zentrieren', fullscreen: 'Vollbild',
    pasteBtn: 'Code einfügen', pastePrompt: 'Build-Code, Link (?b=...), PoB2-Code (Copy PoB von poe.ninja) oder JSON einfügen:', invalidCode: 'Ungültiger Build-Code, Link oder JSON.',
    poeNinjaCors: 'poe.ninja blockiert direkten Browser-Abruf (CORS / internes API).\n\nSo importierst du den Charakter:\n1. Öffne die Charakterseite auf poe.ninja\n2. Klicke auf "Copy PoB"\n3. Füge den kopierten Code hier ein.',
    summaryTitle: 'Build-Übersicht', points: 'Punkte:', level: 'Stufe:', clear: 'Leeren',
    copyLink: 'Link kopieren', copyCode: 'Code kopieren', copiedLink: 'Link kopiert!', copiedCode: 'Code kopiert!',
    questPts: 'aus Quests', noStats: 'Keine numerischen Modifikatoren',
    ascNone: '— Aszendenz —', ascLabel: 'Aszendenz:', loadBtn: 'Laden', cancelBtn: 'Abbrechen'
  },
  fr: {
    zoomHint: 'Ctrl + Molette pour zoomer',
    zoomIn: 'Zoomer (+)', zoomOut: 'Dézoomer (-)', center: 'Centrer la vue', fullscreen: 'Plein écran',
    pasteBtn: 'Coller le code', pastePrompt: 'Collez le code du build, lien (?b=...), code PoB2 (Copy PoB de poe.ninja) ou JSON :', invalidCode: 'Code, lien ou JSON de build invalide.',
    poeNinjaCors: 'poe.ninja bloque la récupération directe depuis le navigateur (CORS / API interne).\n\nPour importer ce personnage :\n1. Ouvrez la page du personnage sur poe.ninja\n2. Cliquez sur "Copy PoB"\n3. Collez le code copié ici.',
    summaryTitle: 'Résumé du build', points: 'Points :', level: 'Niveau :', clear: 'Effacer',
    copyLink: 'Copier le lien', copyCode: 'Copier le code', copiedLink: 'Lien copié !', copiedCode: 'Code copié !',
    questPts: 'des quêtes', noStats: 'Aucun modificateur numérique',
    ascNone: '— Ascendance —', ascLabel: 'Ascendance :', loadBtn: 'Charger', cancelBtn: 'Annuler'
  },
  es: {
    zoomHint: 'Ctrl + Rueda para hacer zoom',
    zoomIn: 'Acercar (+)', zoomOut: 'Alejar (-)', center: 'Centrar vista', fullscreen: 'Pantalla completa',
    pasteBtn: 'Pegar código', pastePrompt: 'Pega el código de la build, enlace (?b=...), código PoB2 (Copy PoB de poe.ninja) o JSON:', invalidCode: 'Código, enlace o JSON de build no válido.',
    poeNinjaCors: 'poe.ninja bloquea la descarga directa desde el navegador (CORS / API interna).\n\nPara importar este personaje:\n1. Abre la página del personaje en poe.ninja\n2. Haz clic en "Copy PoB"\n3. Pega el código copiado aquí.',
    summaryTitle: 'Resumen del build', points: 'Puntos:', level: 'Nivel:', clear: 'Limpiar',
    copyLink: 'Copiar enlace', copyCode: 'Copiar código', copiedLink: '¡Enlace copiado!', copiedCode: '¡Código copiado!',
    questPts: 'de misiones', noStats: 'Sin modificadores numéricos',
    ascNone: '— Ascendencia —', ascLabel: 'Ascendencia:', loadBtn: 'Cargar', cancelBtn: 'Cancelar'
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
  if (el('hud-asc-label')) el('hud-asc-label').textContent = t('ascLabel');
  if (el('paste-modal-title')) el('paste-modal-title').textContent = t('pastePrompt');
  if (el('paste-modal-apply')) el('paste-modal-apply').textContent = t('loadBtn');
  if (el('paste-modal-cancel')) el('paste-modal-cancel').textContent = t('cancelBtn');
  const ascSel = el('hud-asc-select');
  if (ascSel && ascSel.options.length > 0 && ascSel.options[0].value === '') {
    ascSel.options[0].textContent = t('ascNone');
  }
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
  el('hud-copy-code').addEventListener('click', () => copyText(encodeBuild(renderer.activeClass || 'Monk', renderer.asc || '', [...graph.selected]), el('hud-copy-code'), t('copiedCode')));
  const pasteModal = el('paste-modal');
  const pasteInput = el('paste-modal-input');
  const pasteMsg = el('paste-modal-msg');
  const closePasteModal = () => { if (pasteModal) pasteModal.style.display = 'none'; };

  el('hud-paste-btn').addEventListener('click', () => {
    pasteInput.value = '';
    pasteMsg.textContent = '';
    pasteModal.style.display = 'flex';
    setTimeout(() => pasteInput.focus(), 20);
  });
  el('paste-modal-cancel').addEventListener('click', closePasteModal);
  pasteModal.addEventListener('click', (e) => { if (e.target === pasteModal) closePasteModal(); });
  el('paste-modal-apply').addEventListener('click', async () => {
    const trimmed = pasteInput.value.trim();
    if (!trimmed) return;
    if (/poe\.ninja\/poe2\/profile\//i.test(trimmed)) {
      pasteMsg.textContent = t('poeNinjaCors');
      return;
    }
    const ok = await applyBuildCode(trimmed);
    if (!ok) {
      pasteMsg.textContent = t('invalidCode');
      return;
    }
    closePasteModal();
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

  // Selektor klasy i ascendancji (panel boczny + HUD) - zmienia tło, punkt startowy i drzewo ascendancji.
  const populateAscendancies = (className) => {
    const ascSel = el('hud-asc-select');
    if (!ascSel || !renderer?.getAscendancies) return;
    const list = renderer.getAscendancies(className);
    ascSel.length = 0;
    ascSel.add(new Option(t('ascNone'), ''));
    list.forEach(a => ascSel.add(new Option(a.name, a.id)));
  };

  const onClassChange = async (className) => {
    if (!className) return;
    if (el('class-select')) el('class-select').value = className.toLowerCase();
    if (el('hud-class-select')) el('hud-class-select').value = className.charAt(0).toUpperCase() + className.slice(1).toLowerCase();
    await renderer.setBackgroundClass(className);
    populateAscendancies(className);
    renderHudSummary();
    syncBuildUrl();
  };
  el('class-select').addEventListener('change', e => onClassChange(e.target.value));
  el('hud-class-select').addEventListener('change', e => onClassChange(e.target.value));
  el('hud-asc-select').addEventListener('change', e => {
    renderer.setAscendancy(e.target.value);
    renderHudSummary();
    syncBuildUrl();
  });
  populateAscendancies(renderer.activeClass || 'Monk');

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
  let ptsMain = 0;
  let ptsAsc = 0;
  for (const k of graph.selected) {
    if (renderer.raw?.nodes?.[k]?.ascendancyId) ptsAsc++;
    else ptsMain++;
  }
  const hasAsc = !!(renderer && renderer.asc);
  if (ptsMain === 0 && ptsAsc === 0 && !hasAsc) {
    box.style.display = 'none';
    return;
  }
  box.style.display = 'flex';
  el('hud-points').textContent = ptsMain;
  el('hud-level').textContent = ptsMain <= 99 ? String(ptsMain + 1) : `100 (+${ptsMain - 99} ${t('questPts')})`;
  const ascWrap = el('hud-asc-wrap');
  const ascPtsEl = el('hud-asc-points');
  if (ascWrap && ascPtsEl) {
    if (hasAsc || ptsAsc > 0) {
      ascWrap.style.display = 'inline';
      ascPtsEl.textContent = `${ptsAsc} / 8`;
      ascPtsEl.style.color = ptsAsc > 8 ? '#f87171' : '#eed592';
    } else {
      ascWrap.style.display = 'none';
    }
  }
  const lines = aggregateStats([...graph.selected], graph);
  el('hud-stats-list').innerHTML = lines.length
    ? lines.map(l => `<li>${l}</li>`).join('')
    : `<li style="color:#94a3b8">${escapeHtml(t('noStats'))}</li>`;
}

function encodeBuild(className, ascId, keys) {
  if (Array.isArray(ascId)) { keys = ascId; ascId = ''; }
  const cls = (className || 'Monk').trim();
  const head = ascId ? `${cls}~${ascId}` : cls;
  const encodedKeys = (keys || []).map(k => (/^\d+$/.test(k) ? Number(k).toString(36) : '_' + encodeURIComponent(k)));
  const raw = [head, ...encodedKeys].join('.');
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
  if (parts.length < 2 || !/^[A-Za-z]{3,20}$/.test(parts[0].split('~')[0])) return null;
  const [className, ascId = ''] = parts[0].split('~');
  const keys = parts.slice(1).filter(Boolean).map(p => (
    p.startsWith('_') ? decodeURIComponent(p.slice(1)) : String(parseInt(p, 36))
  ));
  return { className, ascId, keys };
}

function getShareUrl() {
  const code = encodeBuild(renderer.activeClass || 'Monk', renderer.asc || '', [...graph.selected]);
  try {
    const url = new URL(window.location.href);
    if (graph.selected.size > 0 || renderer.asc) url.searchParams.set('b', code);
    else url.searchParams.delete('b');
    return url.toString();
  } catch {
    return `${window.location.pathname}?b=${code}`;
  }
}

function syncBuildUrl() {
  try {
    const url = new URL(window.location.href);
    if (graph.selected.size > 0 || renderer.asc) {
      url.searchParams.set('b', encodeBuild(renderer.activeClass || 'Monk', renderer.asc || '', [...graph.selected]));
    } else {
      url.searchParams.delete('b');
    }
    window.history.replaceState(null, '', url.toString());
  } catch {
    // Ignoruj w środowiskach ograniczających replaceState.
  }
}

async function decodePoB2(input) {
  let xmlText = String(input || '').trim();
  if (!xmlText.startsWith('<')) {
    const b64 = xmlText.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '==='.slice((b64.length + 3) % 4);
    const bin = atob(padded);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    if (typeof DecompressionStream === 'undefined') return null;
    try {
      xmlText = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))).text();
    } catch {
      xmlText = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
    }
  }
  if (!xmlText.includes('<PathOfBuilding')) return null;
  const doc = new DOMParser().parseFromString(xmlText, 'text/xml');
  const buildEl = doc.querySelector('Build');
  const specEl = doc.querySelector('Tree > Spec');
  let className = buildEl?.getAttribute('className') || '';
  if (!className && specEl?.getAttribute('classId') != null) {
    const cid = Number(specEl.getAttribute('classId'));
    className = renderer.raw?.classes?.[cid]?.name || '';
  }
  const ascId = specEl?.getAttribute('ascendancyInternalId') || buildEl?.getAttribute('ascendClassName') || '';
  const rawNodes = specEl?.getAttribute('nodes') || '';
  const keys = rawNodes.split(',').map(s => s.trim()).filter(Boolean);
  return { className, ascId, keys };
}

function decodePoeNinjaJson(input) {
  const txt = String(input || '').trim();
  if (!txt.startsWith('{')) return null;
  const data = JSON.parse(txt);
  const rawNodes = data.passiveSelection || data.selectedKeys || data.nodes || [];
  if (!Array.isArray(rawNodes)) return null;
  let className = data.class || data.className || '';
  if (typeof className === 'number') className = renderer.raw?.classes?.[className]?.name || '';
  const ascId = data.ascendancy || data.ascendancyName || '';
  return { className: String(className || ''), ascId: String(ascId || ''), keys: rawNodes.map(String) };
}

async function applyBuildCode(input) {
  let parsed = null;
  try {
    parsed = decodePoeNinjaJson(input);
  } catch {
    parsed = null;
  }
  if (!parsed) {
    try {
      parsed = decodeBuild(input);
    } catch {
      parsed = null;
    }
  }
  if (!parsed) {
    try {
      parsed = await decodePoB2(input);
    } catch {
      parsed = null;
    }
  }
  if (!parsed) return false;

  let resolvedAscId = '';
  if (parsed.className) {
    if (el('class-select')) el('class-select').value = parsed.className.toLowerCase();
    if (el('hud-class-select')) el('hud-class-select').value = parsed.className.charAt(0).toUpperCase() + parsed.className.slice(1).toLowerCase();
    await renderer.setBackgroundClass(parsed.className);
    const ascSel = el('hud-asc-select');
    if (ascSel && renderer.getAscendancies) {
      const list = renderer.getAscendancies(parsed.className);
      ascSel.length = 0;
      ascSel.add(new Option(t('ascNone'), ''));
      list.forEach(a => ascSel.add(new Option(a.name, a.id)));
      if (parsed.ascId) {
        const match = list.find(a => a.id === parsed.ascId || a.name.toLowerCase() === parsed.ascId.toLowerCase());
        resolvedAscId = match ? match.id : '';
      }
      ascSel.value = resolvedAscId;
    }
  }
  if (resolvedAscId) renderer.setAscendancy(resolvedAscId);
  graph.clearSelection();
  for (const k of parsed.keys) {
    const node = graph.getNode(String(k)) || graph.getNodeBySkill(k);
    if (!node) continue;
    if (node.key === graph.activeStartKey || node.key === graph.activeAscStartKey || node.type === 'classStart' || node.flags?.ascendancyStart) continue;
    graph.selected.add(node.key);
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
