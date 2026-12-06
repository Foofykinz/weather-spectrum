// Generated data checks (CI and before a deploy): every JSON file the site serves parses, and the
// statistics files agree with their index (one dataset version, the summary format the code reads,
// a year file for every year the index covers, each carrying the index's version). A data rebuild
// that leaves a file behind, or code and data of different formats, fails here instead of in a
// visitor's browser ("being updated, reload").
//
//   node scripts/check-data.mjs
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { AGG_FORMAT } from '../src/studio/stats/agg.js';

const problems = [];
const say = (m) => problems.push(m);
let files = 0;
let bytes = 0;

const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (name.endsWith('.json')) {
      const buf = readFileSync(p);
      files++;
      bytes += buf.length;
      try {
        JSON.parse(buf.toString('utf8'));
      } catch (e) {
        say(`${p}: not valid JSON (${e.message})`);
      }
    }
  }
};
for (const d of ['public/data', 'public/replays', 'src/seo']) if (existsSync(d)) walk(d);

// Statistics: index, cubes and year files.
const S = 'public/data/stats';
const ix = JSON.parse(readFileSync(`${S}/index.json`, 'utf8'));
if (!ix.version) say('stats index: no version');
if ((ix.format ?? 1) !== AGG_FORMAT) say(`stats index: format ${ix.format}, the code reads ${AGG_FORMAT}`);
for (const [hazard, cov] of Object.entries(ix.coverage || {})) {
  const cube = `${S}/cube-${hazard}.f${AGG_FORMAT}.json`;
  if (!existsSync(cube)) say(`${cube}: missing`);
  else {
    const c = JSON.parse(readFileSync(cube, 'utf8'));
    if (c.v !== ix.version) say(`${cube}: version ${c.v}, index ${ix.version}`);
    if (c.format !== AGG_FORMAT) say(`${cube}: format ${c.format}`);
  }
  for (let y = cov.first; y <= cov.last; y++) {
    const f = `${S}/ev/${hazard}/${y}.json`;
    if (!existsSync(f)) {
      say(`${f}: missing (the index covers ${cov.first}-${cov.last})`);
      continue;
    }
    const j = JSON.parse(readFileSync(f, 'utf8'));
    if (j.v !== ix.version) say(`${f}: version ${j.v}, index ${ix.version}`);
    if (j.year !== y || j.hazard !== hazard) say(`${f}: says ${j.hazard} ${j.year}`);
  }
  const extra = readdirSync(`${S}/ev/${hazard}`).filter((n) => {
    const y = +n.replace('.json', '');
    return !(y >= cov.first && y <= cov.last);
  });
  if (extra.length) say(`${S}/ev/${hazard}: files outside the index's years: ${extra.join(', ')}`);
}

console.log(`${files} JSON files (${(bytes / 1e6).toFixed(1)} MB) read; statistics ${ix.version}, format ${ix.format}.`);
for (const p of problems) console.log(`FAIL ${p}`);
console.log(`\n${problems.length ? 0 : 1} passed, ${problems.length} failed`);
process.exit(problems.length ? 1 : 0);
