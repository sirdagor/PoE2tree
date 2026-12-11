// Skrypt aktualizacji danych PoE2 Passive Skill Tree.
// Uruchomienie:  node scripts/update.mjs
// Opcje:  --source remote|lokalny   (domyślnie remote)
//         --repo <ścieżka do lokalnego klona grindinggear/poe2-skilltree-export>
//         --out   <katalog projektu> (domyślnie katalog rodzica skryptu)
//
// Co robi:
// 1. Pobiera nowy data.json + assets z grindinggear/poe2-skilltree-export (lub kopiuje z lokalnego klona).
// 2. Normalizuje dane (app/core/normalizer.mjs) -> data/data.normalized.json.
// 3. Porównuje z poprzednim snapshotem -> data/update-report.json (nowe/usunięte węzły, zmiany schematu).
// 4. Wypisuje raport różnic na stdout.

import { normalize, diffSnapshots } from '../app/core/normalizer.mjs';
import fs from 'fs';
import path from 'path';
import http from 'http';
import https from 'https';

const RAW_BASE = 'https://raw.githubusercontent.com/grindinggear/poe2-skilltree-export/main';
const ASSET_LIST = [
  'background.json', 'background-druid.json', 'background-duelist.json', 'background-huntress.json',
  'background-mercenary.json', 'background-monk.json', 'background-ranger.json', 'background-shadow.json',
  'background-sorceress.json', 'background-warrior.json', 'background-witch.json', 'frame.json',
  'group-background.json', 'jewel.json', 'jewel-radius.json', 'line.json', 'mastery-effect-active.json',
  'mastery-effect-disabled.json', 'skills.json'
];

const args = process.argv.slice(2);
let source = 'remote';
let repo = null;
let outDir = null;
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--source') source = args[++i];
  else if (args[i] === '--repo') repo = args[++i];
  else if (args[i] === '--out') outDir = args[++i];
}

const projectRoot = outDir ? path.resolve(outDir) : path.resolve(__dirname, '..');
const dataDir = path.join(projectRoot, 'data');
const appDir = path.join(projectRoot, 'app');
const assetsDir = path.join(projectRoot, 'assets');
fs.mkdirSync(dataDir, { recursive: true });
fs.mkdirSync(assetsDir, { recursive: true });

function fetchBuffer(url) {
  return new Promise((resolve, reject) => {
    const lib = url.startsWith('https:') ? https : http;
    lib.get(url, { headers: { 'User-Agent': 'poe2-skilltree-update-script' } }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => {
        if (res.statusCode !== 200) reject(new Error(`${url} -> HTTP ${res.statusCode}`));
        else resolve(Buffer.concat(chunks));
      });
    }).on('error', reject);
  });
}

async function copyFile(from, to) {
  await fs.promises.copyFile(from, to);
}

async function main() {
  const report = { startedAt: new Date().toISOString(), source, steps: [], warnings: [], errors: [] };
  const step = (msg) => { report.steps.push({ msg, at: new Date().toISOString() }); process.stdout.write(`[${new Date().toISOString()}] ${msg}\n`); };

  let rawPath = path.join(dataDir, 'data.json.new');
  let assetsOK = 0;

  try {
    if (source === 'remote') {
      step('Pobieranie data.json z grindinggear/poe2-skilltree-export…');
      const buffer = await fetchBuffer(`${RAW_BASE}/data.json`);
      fs.writeFileSync(rawPath, buffer);
      step(`Pobrano data.json (${Math.round(buffer.length / 1024)} KB).`);
      step('Pobieranie zasobów (sprity/tła z folderu assets/)…');
      let assetsOK = 0;
      for (const name of ASSET_LIST) {
        try {
          const buf = await fetchBuffer(`${RAW_BASE}/assets/${name}`);
          fs.writeFileSync(path.join(assetsDir, name), buf);
          assetsOK++;
        } catch (e) {
          report.warnings.push(`assets/${name}: ${e.message}`);
        }
      }
      step(`Zasoby: ${assetsOK}/${ASSET_LIST.length} pobrano.`);
    } else {
      if (!repo) throw new Error('Dla --source lokalny wymagany jest --repo <ścieżka klona>.');
      step(`Kopiowanie data.json i assets z lokalnego klona: ${repo}…`);
      await copyFile(path.join(repo, 'data.json'), rawPath);
      for (const name of ASSET_LIST) {
        try { await copyFile(path.join(repo, 'assets', name), path.join(assetsDir, name)); assetsOK++; } catch (e) { report.warnings.push(`assets/${name}: ${e.message}`); }
      }
      step(`Zasoby: ${assetsOK}/${ASSET_LIST.length} skopiowano.`);
    }

    // Normalizacja
    step('Normalizacja danych (app/core/normalizer.mjs)…');
    const raw = JSON.parse(fs.readFileSync(rawPath, 'utf8'));
    const snapshot = normalize(raw);

    // Poprzedni snapshot do diffu
    const prevPath = path.join(dataDir, 'data.normalized.json');
    let diff = null;
    if (fs.existsSync(prevPath)) {
      const prev = JSON.parse(fs.readFileSync(prevPath, 'utf8'));
      diff = diffSnapshots(prev, snapshot);
      step(`Różnice vs poprzedni snapshot: +${diff.addedCount} -${diff.removedCount} ~${diff.changedCount} węzłów.`);
      if (diff.schemaChanges.addedNodeKeys.length) {
        report.warnings.push(`NOWE KLUCZE WĘZŁA (schema drift): ${diff.schemaChanges.addedNodeKeysTotal} wystąpień, np. ${diff.schemaChanges.addedNodeKeys.map(c => c.id + '/' + c.key).join(', ')}`);
      }
      if (diff.schemaChanges.addedTopLevel.length) {
        report.warnings.push(`NOWE KLUCZE NA POZIOMIE GŁÓWNYM: ${diff.schemaChanges.addedTopLevel.join(', ')}`);
      }
    } else {
      step('Brak poprzedniego snapshotu — tworzenie pierwszego.');
    }

    // Zapis
    fs.writeFileSync(path.join(dataDir, 'data.normalized.json'), JSON.stringify(snapshot, null, 1));
    fs.copyFileSync(rawPath, path.join(dataDir, 'data.json'));
    fs.unlinkSync(rawPath);

    report.finishedAt = new Date().toISOString();
    report.snapshot = {
      nodeCount: snapshot.nodeCount,
      edgeCount: snapshot.edgeCount,
      warningCount: snapshot.meta.warningCount,
      warnings: snapshot.meta.warnings.slice(0, 50)
    };
    report.diff = diff;
    fs.writeFileSync(path.join(dataDir, 'update-report.json'), JSON.stringify(report, null, 1));

    process.stdout.write('\n=== PODSUMOWANIE ===\n');
    process.stdout.write(`Węzły: ${snapshot.nodeCount} | Krawędzie: ${snapshot.edgeCount} | Ostrzeżenia adaptera: ${snapshot.meta.warningCount}\n`);
    if (diff) process.stdout.write(`Różnice: dodano ${diff.addedCount}, usunięto ${diff.removedCount}, zmieniono ${diff.changedCount}\n`);
    process.stdout.write(`Zapisano: data/data.normalized.json, data/update-report.json\n`);
    process.stdout.write(`Zasoby w: assets/\n`);
    if (report.warnings.length) process.stdout.write(`UWAGI: ${report.warnings.length} — zobacz data/update-report.json\n`);
  } catch (err) {
    report.errors.push(err.message);
    process.stderr.write(`BŁĄD: ${err.message}\n`);
    process.exit(1);
  }
}

main();
