#!/usr/bin/env node
// Production provisioning for Animation Corner's archive: PRINTS the steps; runs them only with
// --execute (and only after the owner has approved creating these resources and deploying).
//
//   node scripts/animation/provision.mjs            # print the plan (default; changes nothing)
//   node scripts/animation/provision.mjs --execute  # run it (needs `wrangler login`)
//
// Creates (if absent): R2 bucket weather-spectrum-archive, D1 weather-spectrum-archive-registry;
// applies archive-worker/migrations remotely; deploys archive-worker. Never touches Hail
// Spectrum's resources (hail-spectrum-*), which this project only reads.
import { execFileSync } from 'node:child_process';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const execute = process.argv.includes('--execute');
const STEPS = [
  ['Create the archive bucket', ['r2', 'bucket', 'create', 'weather-spectrum-archive']],
  ['Create the registry database (copy its database_id into archive-worker/wrangler.toml)', ['d1', 'create', 'weather-spectrum-archive-registry']],
  ['Apply the registry migrations', ['d1', 'migrations', 'apply', 'weather-spectrum-archive-registry', '--remote']],
  ['Check the Worker builds', ['deploy', '--dry-run']],
  ['Deploy the archive Worker', ['deploy']],
];
const bin = join(ROOT, 'glm-worker', 'node_modules', 'wrangler', 'bin', 'wrangler.js');
console.log(execute ? 'EXECUTING (approved run)' : 'PLAN ONLY: nothing is created. Steps, in order:');
for (const [what, args] of STEPS) {
  if (args.some((a) => /^hail-spectrum/i.test(a))) throw new Error('Refusing a Hail Spectrum resource.');
  console.log(`\n# ${what}\n(cd archive-worker && npx wrangler ${args.join(' ')})`);
  if (!execute) continue;
  if (args[0] === 'd1' && args[1] === 'migrations') {
    const toml = execFileSync(process.execPath, ['-e', "process.stdout.write(require('fs').readFileSync('wrangler.toml','utf8'))"], { cwd: join(ROOT, 'archive-worker') }).toString();
    if (/database_id = "0{8}-/.test(toml)) throw new Error('Set database_id in archive-worker/wrangler.toml first (from the d1 create output), then run again.');
  }
  try {
    execFileSync(process.execPath, [bin, ...args], { cwd: join(ROOT, 'archive-worker'), stdio: 'inherit' });
  } catch (e) {
    if (/create/.test(args[1]) || args[1] === 'create') console.log('(it may exist already: continuing)');
    else throw e;
  }
}
console.log(`\nThen upload (after approval): node scripts/animation/archive-upload.mjs --remote --approved --start <day> --end <day>
And build the site with VITE_ARCHIVE_URL=https://<archive worker host>/v1 (Animation Corner reads the archive there).`);
