// Runs the real site build into a throwaway folder, so a test reads the files that would ship.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = new URL('../../', import.meta.url).pathname;
// A build in a test must not inherit Cloudflare's build variables or a launch switch from the shell.
const BUILD_VARS = ['CF_PAGES', 'CF_PAGES_BRANCH', 'CF_PAGES_URL', 'CF_PAGES_COMMIT_SHA', 'UMAMI_WEBSITE_ID', 'GSC_VERIFICATION', 'ET_TODAY', 'ET_DATA', 'ET_CONTRACT', 'EI_LAUNCH', 'APP_STORE_LIVE', 'EI_HEATMAP', 'POSTHOG_KEY'];
// main: a plain build, every flag off. launch: a main build with the flags on. preview: flags on, sample sets in.
const MODE_ARGS = { preview: ['--preview'], main: [], launch: ['--launch'] };

/**
 * Builds the site. The caller removes `out` when it is done.
 * @param {object} [options]
 * @param {'preview'|'main'|'launch'} [options.mode]
 * @param {string} [options.today] Ontario date the build runs on. Default: the data's last full check, so the data is fresh.
 * @param {object|string} [options.data] hospital data, or a path to it. Default: data/hospitals.json.
 * @param {string} [options.out] folder to build into. Default: a new temporary folder.
 * @param {Record<string, string>} [options.extraEnv] extra environment for the build, for example ET_CONTRACT.
 * @param {boolean} [options.allowStale] pass --allow-stale, for a main build on a date that makes the data old.
 * @returns {{ out: string, code: number|null, stdout: string, stderr: string }}
 */
export function buildSite({ mode = 'preview', today, data, out, extraEnv = {}, allowStale = false } = {}) {
  if (!Object.hasOwn(MODE_ARGS, mode)) throw new Error(`buildSite: mode must be preview, main or launch, not "${mode}"`);
  const env = { ...process.env };
  for (const name of BUILD_VARS) delete env[name];
  const scratch = mkdtempSync(join(tmpdir(), 'ei-build-in-'));
  try {
    let dataPath = typeof data === 'string' ? data : null;
    if (data && typeof data === 'object') { dataPath = join(scratch, 'hospitals.json'); writeFileSync(dataPath, JSON.stringify(data)); }
    if (dataPath) env.ET_DATA = dataPath;
    env.ET_TODAY = today ?? JSON.parse(readFileSync(dataPath ?? root + 'data/hospitals.json', 'utf8')).dataset_checked;
    const dir = out ?? mkdtempSync(join(tmpdir(), 'ei-build-'));
    const args = [root + 'scripts/build-dist.mjs', '--out', dir, ...MODE_ARGS[mode], ...(allowStale ? ['--allow-stale'] : [])];
    const run = spawnSync(process.execPath, args, { env: { ...env, ...extraEnv }, encoding: 'utf8' });
    return { out: dir, code: run.status, stdout: run.stdout, stderr: run.stderr };
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

/** Every file under a built folder, as paths relative to it, sorted. */
export function builtFiles(out) {
  const walk = (dir) => readdirSync(dir).flatMap((name) => (statSync(join(dir, name)).isDirectory() ? walk(join(dir, name)) : [join(dir, name)]));
  return walk(out).map((file) => file.slice(out.length + 1)).sort();
}
