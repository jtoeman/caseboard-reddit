// Turns the Puzzles tab of the Caseboard sheet into one JSON file per day under
// src/server/data/cases/YYYY-MM-DD.json. These files are bundled into the server only.
//
//   npm run cases                      download the sheet and rebuild every day
//   npm run cases -- --file puzzles.csv   use a CSV you already downloaded
//
// The parsing below is copied from the web game (parseCsv, normalizeDate_, buildPuzzleMap,
// assignRandomDoublesIfMissing_, validatePuzzle) so a day means exactly the same thing in
// both versions. A day that does not validate is left out and listed in the report.
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';

const SHEET_ID = '1x6s2B4He9OoMUQgSuK1Rm3Ag7QWJ_ZuvaygkUGn_POo';
const CSV_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=Puzzles`;
const OUT_DIR = new URL('../src/server/data/cases/', import.meta.url);
const REPORT_THROUGH = '2026-12-31';

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else { inQuotes = false; }
      } else {
        field += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ',') {
      row.push(field); field = '';
    } else if (c === '\r') {
      // ignore; \n ends the row
    } else if (c === '\n') {
      row.push(field); rows.push(row); row = []; field = '';
    } else {
      field += c;
    }
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((v) => v !== ''));
}

function normalizeDate(v) {
  const s = (v || '').trim();
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return s;
  return `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
}

function hashSeed(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (Math.imul(31, h) + str.charCodeAt(i)) | 0;
  return h >>> 0;
}

function mulberry32(seed) {
  let a = seed;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Same seeded pick as the web game, so every player gets the same pair for that date.
function assignRandomDoublesIfMissing(p) {
  if (p.doubleCost.length !== 0) return;
  const pool = p.words.filter((w) => p.targets.indexOf(w) === -1);
  if (pool.length < 2) return;
  const rand = mulberry32(hashSeed(p.date));
  const available = pool.slice();
  const picks = [];
  while (picks.length < 2 && available.length) {
    const idx = Math.floor(rand() * available.length);
    picks.push(available[idx]);
    available.splice(idx, 1);
  }
  p.doubleCost = picks;
}

function buildPuzzleMap(dataRows) {
  const map = {};
  const openingGroups = {};
  const duplicates = {};
  for (const r of dataRows) {
    const date = normalizeDate(r[0]);
    const word = (r[1] || '').trim().toUpperCase();
    if (!date || !word) continue;
    if (!map[date]) {
      map[date] = { date, words: [], targets: [], doubleCost: [], openingClues: [], followupClues: [], theme: '' };
      openingGroups[date] = { order: [], groups: {} };
    }
    const p = map[date];
    if (!p.theme && r[5] && r[5].trim()) p.theme = r[5].trim();
    if (p.words.indexOf(word) !== -1) {
      (duplicates[date] ||= []).push(word);
      continue;
    }
    p.words.push(word);
    const status = (r[2] || '').trim().toLowerCase();
    if (status === 'target') {
      p.targets.push(word);
      const openingLabel = (r[3] || '').trim();
      if (openingLabel) {
        const og = openingGroups[date];
        if (!og.groups[openingLabel]) { og.groups[openingLabel] = []; og.order.push(openingLabel); }
        og.groups[openingLabel].push(word);
      }
      const followLabel = (r[4] || '').trim();
      if (followLabel) p.followupClues.push({ label: followLabel, words: [word] });
    } else if (status === 'double') {
      p.doubleCost.push(word);
    }
  }
  for (const d of Object.keys(map)) {
    const og = openingGroups[d];
    map[d].openingClues = og.order.map((label) => ({ label, count: og.groups[label].length, words: og.groups[label] }));
    map[d].autoDoubles = map[d].doubleCost.length === 0;
    assignRandomDoublesIfMissing(map[d]);
  }
  return { map, duplicates };
}

// The web game's validatePuzzle, returning the reasons instead of true/false.
function problemsWith(p) {
  const out = [];
  if (p.words.length !== 25) out.push(`${p.words.length} words (needs 25)`);
  if (p.targets.length !== 8) out.push(`${p.targets.length} targets (needs 8)`);
  if (p.doubleCost.length !== 2) out.push(`${p.doubleCost.length} doubles (needs 2)`);
  if (!p.targets.every((w) => p.words.includes(w))) out.push('a target is not on the board');
  if (!p.doubleCost.every((w) => p.words.includes(w) && !p.targets.includes(w))) out.push('a double is a target or not on the board');
  if (p.followupClues.length !== 8) out.push(`${p.followupClues.length} follow-up clues (needs 8)`);
  const openingCount = p.openingClues.reduce((n, c) => n + c.count, 0);
  if (openingCount !== 8) out.push(`opening clues cover ${openingCount} targets (needs 8)`);
  return out;
}

function addDays(iso, days) {
  const t = new Date(`${iso}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + days);
  return t.toISOString().slice(0, 10);
}

async function readCsv() {
  const i = process.argv.indexOf('--file');
  if (i !== -1) return readFileSync(process.argv[i + 1], 'utf8');
  const res = await fetch(CSV_URL);
  if (!res.ok) throw new Error(`Sheet download failed: HTTP ${res.status}`);
  return res.text();
}

const text = await readCsv();
const { map, duplicates } = buildPuzzleMap(parseCsv(text).slice(1));
const dates = Object.keys(map).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
const valid = dates.filter((d) => problemsWith(map[d]).length === 0);
if (!valid.length) throw new Error('No valid cases in the sheet.');

mkdirSync(OUT_DIR, { recursive: true });
for (const f of readdirSync(OUT_DIR)) if (f.endsWith('.json')) rmSync(new URL(f, OUT_DIR));
for (const d of valid) {
  const { autoDoubles, ...p } = map[d];
  writeFileSync(new URL(`${d}.json`, OUT_DIR), JSON.stringify(p, null, 2) + '\n');
}

console.log(`Sheet dates: ${dates[0]} to ${dates[dates.length - 1]}`);
console.log(`Valid cases written: ${valid.length} (first ${valid[0]}, last ${valid[valid.length - 1]})`);
const missing = [];
const invalid = [];
for (let d = valid[0]; d <= REPORT_THROUGH; d = addDays(d, 1)) {
  if (!map[d]) missing.push(d);
  else if (problemsWith(map[d]).length) invalid.push(`${d}: ${problemsWith(map[d]).join('; ')}`);
}
if (invalid.length) console.log(`\nIn the sheet but not a valid case:\n  ${invalid.join('\n  ')}`);
if (missing.length) console.log(`\nNot in the sheet at all (through ${REPORT_THROUGH}):\n  ${missing.join(', ')}`);
const dupLines = Object.entries(duplicates).map(([d, ws]) => `${d}: ${ws.join(', ')}`);
if (dupLines.length) console.log(`\nDuplicate words in a day:\n  ${dupLines.join('\n  ')}`);
const autos = valid.filter((d) => map[d].autoDoubles);
if (autos.length) console.log(`\nDoubles picked automatically (sheet left them blank): ${autos.join(', ')}`);
