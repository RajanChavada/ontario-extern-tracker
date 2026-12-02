// Loads verification-only packages (playwright-core, pngjs, pixelmatch) from a
// tooling folder OUTSIDE the repo, so Cloudflare never installs them.
// Set EI_VERIFY_TOOLS to override the folder.
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const TOOLS_DIR = process.env.EI_VERIFY_TOOLS
  || path.join(os.homedir(), 'Documents/startup/ei-verify-tools');

const require = createRequire(path.join(TOOLS_DIR, 'package.json'));

export function tool(name) {
  if (!existsSync(path.join(TOOLS_DIR, 'node_modules', name))) {
    throw new Error(`${name} is not installed in ${TOOLS_DIR}. Run: npm install --prefix "${TOOLS_DIR}"`);
  }
  const mod = require(name);
  return mod.default ?? mod;
}

// Google Chrome is used through channel: 'chrome', so no browser download is needed.
export async function launchChrome() {
  const { chromium } = tool('playwright-core');
  return chromium.launch({ channel: 'chrome', headless: true });
}

export function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : fallback;
}
