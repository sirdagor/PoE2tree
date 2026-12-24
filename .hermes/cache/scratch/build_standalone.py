from pathlib import Path

root = Path('C:/AI/PoE')

# --- 1. CSS ---
css = (root / 'css' / 'style.css').read_text(encoding='utf-8')

# --- 2. Dane RAW_DATA ---
raw_data_text = (root / 'data' / 'raw-data.js').read_text(encoding='utf-8')
raw_data_json = raw_data_text.split('export const RAW_DATA = ', 1)[1].rsplit(';', 1)[0]

# --- 3. Dane ASSETS ---
assets_text = (root / 'data' / 'embedded-assets.js').read_text(encoding='utf-8')
assets_json = assets_text.split('export const ASSETS = ', 1)[1].rsplit(';', 1)[0]

# --- 4. Kod JS ze wszystkich modułów (połączony, bez importów) ---
js_parts = []

norm = (root / 'js' / 'core' / 'normalizer.js').read_text(encoding='utf-8')
norm = norm.replace("export default { normalize, diffSnapshots, SCHEMA_VERSION, KNOWN_NODE_KEYS, KNOWN_TOP_LEVEL_KEYS };", "")
js_parts.append("/* ===== normalizer ===== */\n" + norm)

graph = (root / 'js' / 'core' / 'graph.js').read_text(encoding='utf-8')
graph = graph.replace("export default SkillGraph;", "")
js_parts.append("/* ===== graph ===== */\n" + graph)

rend = (root / 'js' / 'ui' / 'renderer.js').read_text(encoding='utf-8')
rend = rend.replace("export default Renderer;", "")
js_parts.append("/* ===== renderer ===== */\n" + rend)

off = (root / 'js' / 'ui' / 'official.js').read_text(encoding='utf-8')
off = off.replace("import { Renderer } from '../core/renderer.js';\n", "")
off = off.replace("import { ASSETS } from '../../data/embedded-assets.js';\n", "")
off = off.replace("export default OfficialRenderer;", "")
js_parts.append("/* ===== official ===== */\n" + off)

main = (root / 'js' / 'main.js').read_text(encoding='utf-8')
main_lines = main.split('\n')
filtered = [l for l in main_lines if not l.strip().startswith('import ')]
main = '\n'.join(filtered)
main = main.replace("RAW_DATA", "window.__POE2_RAW_DATA__")
main = main.replace("window.window.__POE2_RAW_DATA__", "window.__POE2_RAW_DATA__")
js_parts.append("/* ===== main ===== */\n" + main)

js_combined = '\n\n'.join(js_parts)

# --- 5. Zbuduj index.html ---
html = """<!DOCTYPE html>
<html lang="pl">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>PoE2 Passive Skill Tree — Zhackowana Rozwałka w Wujasowie</title>
<style>
""" + css + """</style>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E">
</head>
<body>
<header class="bar">
  <h1>PoE2 Passive Skill Tree</h1>
  <span class="chip" id="status">Ładowanie…</span>
  <div class="schema-warning" id="schema-warnings">
    <div class="schema-warning-header" id="schema-warnings-header">
      <strong>Ostrzeżenia schematu (adapter):</strong> <span id="warn-count">0</span>
      <button id="btn-schema-details" class="schema-btn">Pokaż szczegóły</button>
    </div>
    <div id="schema-warnings-body" class="schema-warning-body" style="display:none;">
      <span id="warn-text"></span>
    </div>
  </div>
</header>

<div class="shell">
  <aside class="panel panel-left">
    <h3>Wyszukiwarka</h3>
    <div class="search-box">
      <input type="search" id="search" placeholder="Szukaj węzła po nazwie lub statystykach…">
      <button id="btn-search-clear" title="Wyczyść">✕</button>
    </div>
    <div id="results" class="results"></div>

    <h3 class="mt">Nawigacja</h3>
    <div class="toolbar">
      <button id="btn-fit">Dopasuj widok</button>
      <button id="btn-reset">Reset widoku</button>
    </div>

    <h3 class="mt">Klasa</h3>
    <select id="class-select">
      <option value="">— wybierz klasę —</option>
      <option value="marauder">Marauder</option>
      <option value="templar">Templar</option>
      <option value="witch">Witch</option>
      <option value="ranger">Ranger</option>
      <option value="duelist">Duelist</option>
      <option value="monk">Monk</option>
      <option value="sorceress">Sorceress</option>
      <option value="shadow">Shadow</option>
      <option value="warrior">Warrior</option>
      <option value="druid">Druid</option>
    </select>

    <h3 class="mt">Ascendancja</h3>
    <select id="asc-select" style="display:none;">
      <option value="">— brak ascendancji —</option>
    </select>

    <h3 class="mt">Alokacja</h3>
    <p>Kliknij węzeł na drzewie, aby zaznaczyć/odznaczyć. Grubsze linie to ścieżki alokacji od startów klas.</p>
    <div class="counter">
      <span>Wybrane węzły:</span>
      <strong id="selected-count">0</strong>
    </div>
    <div class="toolbar mt">
      <button id="btn-export">Eksportuj wybrane (JSON)</button>
      <button id="btn-import">Importuj wybrane (JSON)</button>
      <button id="btn-clear">Wyczyść wybór</button>
    </div>
    <div class="hint" id="import-msg"></div>
    <input type="file" id="file-import" accept=".json" style="display:none;">
  </aside>

  <main class="viewport">
    <canvas id="tree-canvas"></canvas>

    <div class="tree-controls" aria-label="Sterowanie widokiem">
      <button id="btn-zoom-in" class="ctrl-btn" title="Powiększ (+)" aria-label="Powiększ">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
          <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
        </svg>
      </button>
      <button id="btn-zoom-out" class="ctrl-btn" title="Pomniejsz (-)" aria-label="Pomniejsz">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
          <line x1="5" y1="12" x2="19" y2="12"/>
        </svg>
      </button>
      <button id="btn-center" class="ctrl-btn" title="Wyśrodkuj widok" aria-label="Wyśrodkuj widok">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
          <circle cx="12" cy="12" r="5"/>
          <circle cx="12" cy="12" r="1.5" fill="currentColor"/>
          <line x1="12" y1="2" x2="12" y2="5"/><line x1="12" y1="19" x2="12" y2="22"/>
          <line x1="2" y1="12" x2="5" y2="12"/><line x1="19" y1="12" x2="22" y2="12"/>
        </svg>
      </button>
      <button id="btn-fullscreen" class="ctrl-btn" title="Pełny ekran" aria-label="Pełny ekran">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M4 9V5a1 1 0 0 1 1-1h4"/><path d="M15 4h4a1 1 0 0 1 1 1v4"/>
          <path d="M20 15v4a1 1 0 0 1-1 1h-4"/><path d="M9 20H5a1 1 0 0 1-1-1v-4"/>
        </svg>
      </button>
    </div>

    <div class="zoom-hint" id="zoom-hint">Ctrl + Scroll to Zoom</div>

    <div class="lang-bar" role="group" aria-label="Język / Language">
      <button class="lang-btn active" data-lang="pl" title="Polski">
        <svg viewBox="0 0 24 16" width="18" height="12"><rect width="24" height="8" fill="#fff"/><rect y="8" width="24" height="8" fill="#dc143c"/></svg>
        <span>PL</span>
      </button>
      <button class="lang-btn" data-lang="en" title="English">
        <svg viewBox="0 0 24 16" width="18" height="12"><rect width="24" height="16" fill="#012169"/><path d="M0,0 L24,16 M24,0 L0,16" stroke="#fff" stroke-width="3"/><path d="M0,0 L24,16 M24,0 L0,16" stroke="#c8102e" stroke-width="1.5"/><path d="M12,0 V16 M0,8 H24" stroke="#fff" stroke-width="5"/><path d="M12,0 V16 M0,8 H24" stroke="#c8102e" stroke-width="3"/></svg>
        <span>EN</span>
      </button>
      <button class="lang-btn" data-lang="de" title="Deutsch">
        <svg viewBox="0 0 24 16" width="18" height="12"><rect width="24" height="5.33" fill="#000"/><rect y="5.33" width="24" height="5.34" fill="#dd0000"/><rect y="10.67" width="24" height="5.33" fill="#ffce00"/></svg>
        <span>DE</span>
      </button>
      <button class="lang-btn" data-lang="fr" title="Français">
        <svg viewBox="0 0 24 16" width="18" height="12"><rect width="8" height="16" fill="#0055a4"/><rect x="8" width="8" height="16" fill="#fff"/><rect x="16" width="8" height="16" fill="#ef4135"/></svg>
        <span>FR</span>
      </button>
      <button class="lang-btn" data-lang="es" title="Español">
        <svg viewBox="0 0 24 16" width="18" height="12"><rect width="24" height="4" fill="#aa151b"/><rect y="4" width="24" height="8" fill="#f1bf00"/><rect y="12" width="24" height="4" fill="#aa151b"/></svg>
        <span>ES</span>
      </button>
    </div>

    <aside id="hud-summary" class="hud-summary" style="display:none;" aria-label="Podsumowanie wybranych węzłów">
      <div class="hud-summary-header">
        <div>
          <div class="hud-summary-title">Podsumowanie buildu</div>
          <div class="hud-summary-meta">
            <span>Punkty: <strong id="hud-points">0</strong></span>
            <span>·</span>
            <span>Poziom: <strong id="hud-level">1</strong></span>
          </div>
        </div>
        <button id="hud-clear-btn" class="hud-clear-btn" title="Wyczyść wybór">Wyczyść</button>
      </div>
      <div class="hud-share-bar">
        <button id="hud-copy-link" class="hud-share-btn" title="Kopiuj link z parametrem ?b=">Kopiuj link</button>
        <button id="hud-copy-code" class="hud-share-btn" title="Kopiuj sam kod buildu">Kopiuj kod</button>
      </div>
      <ul id="hud-stats-list" class="hud-stats-list"></ul>
    </aside>

    <div class="hud-class-box">
      <button id="hud-paste-btn" class="hud-top-btn" title="Wklej kod lub link buildu">Wklej kod</button>
      <select id="hud-class-select" aria-label="Wybór postaci" title="Wybór postaci">
        <option value="Monk">Monk</option>
        <option value="Witch">Witch</option>
        <option value="Ranger">Ranger</option>
        <option value="Duelist">Duelist</option>
        <option value="Shadow">Shadow</option>
        <option value="Warrior">Warrior</option>
        <option value="Sorceress">Sorceress</option>
        <option value="Huntress">Huntress</option>
        <option value="Mercenary">Mercenary</option>
        <option value="Druid">Druid</option>
      </select>
      <select id="hud-asc-select" aria-label="Wybór ascendancji" title="Wybór ascendancji" style="display:none;">
        <option value="">— brak —</option>
      </select>
    </div>

    <div id="tooltip" class="tooltip" style="display:none;"></div>
  </main>

  <aside class="panel panel-right">
    <h3>Szczegóły węzła</h3>
    <div id="details-empty" class="empty">Wskaż lub kliknij węzeł na drzewie.</div>
    <div id="details" class="details" style="display:none;">
      <div id="detail-content"></div>
    </div>
  </aside>
</div>

<script>window.__POE2_RAW_DATA__ = """ + raw_data_json + """;</script>
<script>window.__POE2_ASSETS__ = """ + assets_json + """;</script>
<script>
""" + js_combined + """
</script>
</body>
</html>"""

(root / 'index.html').write_text(html, encoding='utf-8')
print(f'index.html standalone: {len(html)} znaków ({len(html)/1024/1024:.2f} MB)')
