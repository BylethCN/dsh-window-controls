/**
 * Cold-start restore test.
 *
 * Reproduces the real failure: the desktop shell creates its window hidden at
 * the default size, the plugin boots inside that window period, and the shell
 * lays the window out once more when it shows it. The plugin has to survive the
 * hidden phase and the later overwrite, and end up at the remembered geometry.
 *
 * The agent is replaced with tools/fake-agent.mjs (WINDOW_BOUNDS_AGENT_JS), so
 * the real desktop window is never touched.
 */
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const SAVED = { x: 160, y: 66, width: 1600, height: 900 };
const DEFAULT = { x: 319, y: 106, width: 1282, height: 821 };

const profile = await mkdtemp(path.join(tmpdir(), 'window-bounds-boot-'));
const fakeState = path.join(profile, 'fake-agent.json');
const fakeAgent = fileURLToPath(new URL('./fake-agent.mjs', import.meta.url));

await writeFile(
  path.join(profile, 'window-bounds.json'),
  JSON.stringify(
    {
      version: 1,
      settings: { restoreOnStart: true, rememberManual: true },
      saved: { ...SAVED, savedAt: new Date(Date.now() - 86400000).toISOString() },
    },
    null,
    2,
  ),
  'utf8',
);

const startedAt = new Date(Date.now() - 2000).toISOString();
await writeFile(
  fakeState,
  JSON.stringify(
    {
      // The window exists but is still hidden, exactly like the shell's
      // createWindow(preload, show = false) phase.
      visible: false,
      startedAt,
      bounds: { ...DEFAULT },
      calls: [],
      getsThatFail: 0,
    },
    null,
    2,
  ),
  'utf8',
);

process.env.DSH_PROFILE_DIR = profile;
process.env.WINDOW_BOUNDS_AGENT_JS = fakeAgent;
process.env.FAKE_AGENT_STATE = fakeState;

const { apply } = await import('../index.js');

const routes = [];
const disposers = [];
const ctx = {
  get(name) {
    if (name === 'webServer') {
      return {
        register(route) {
          routes.push(route);
          return () => {
            const index = routes.indexOf(route);
            if (index >= 0) routes.splice(index, 1);
          };
        },
      };
    }
    return null;
  },
  effect(fn) {
    disposers.push(fn());
  },
};

const readFake = async () => JSON.parse(await readFile(fakeState, 'utf8'));
const writeFake = async (state) => writeFile(fakeState, JSON.stringify(state, null, 2), 'utf8');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const fail = (message) => {
  console.error(`FAIL ${message}`);
  process.exitCode = 1;
};
const pass = (message) => console.log(`PASS ${message}`);

apply(ctx);

// 1. While the window is hidden the plugin must not place anything.
await sleep(1500);
let fake = await readFake();
const setsWhileHidden = fake.calls.filter((call) => call.action === 'set').length;
setsWhileHidden === 0
  ? pass('no placement while the window is hidden')
  : fail(`placed ${setsWhileHidden} time(s) while hidden`);

// 2. The shell shows the window at its default geometry.
fake = await readFake();
fake.visible = true;
fake.bounds = { ...DEFAULT };
await writeFake(fake);
pass('window shown at the shell default');

// 3. Once the plugin placed it, pretend the shell lays the window out again:
//    that is the overwrite the old implementation never noticed.
let overwritten = false;
for (let attempt = 0; attempt < 40 && !overwritten; attempt += 1) {
  await sleep(150);
  fake = await readFake();
  if (fake.calls.some((call) => call.action === 'set')) {
    fake.bounds = { ...DEFAULT };
    await writeFake(fake);
    overwritten = true;
  }
}
overwritten ? pass('simulated the shell laying the window out again') : fail('the plugin never placed the window');

// 4. It has to retry and end up at the remembered geometry.
let finalBounds = null;
for (let attempt = 0; attempt < 60; attempt += 1) {
  await sleep(200);
  fake = await readFake();
  if (
    fake.bounds.x === SAVED.x &&
    fake.bounds.y === SAVED.y &&
    fake.bounds.width === SAVED.width &&
    fake.bounds.height === SAVED.height
  ) {
    finalBounds = fake.bounds;
    break;
  }
}
finalBounds
  ? pass(`window restored to ${finalBounds.width} × ${finalBounds.height} @ (${finalBounds.x}, ${finalBounds.y})`)
  : fail(`window ended at ${JSON.stringify(fake.bounds)} instead of the saved geometry`);

let savedState = null;
for (let attempt = 0; attempt < 40; attempt += 1) {
  savedState = JSON.parse(await readFile(path.join(profile, 'window-bounds.json'), 'utf8'));
  if (savedState.lastRestore) break;
  await sleep(150);
}
savedState.saved?.width === SAVED.width && savedState.saved?.height === SAVED.height
  ? pass('the remembered geometry was not overwritten during startup')
  : fail(`remembered geometry became ${JSON.stringify(savedState.saved)}`);
savedState.lastRestore?.applied === true
  ? pass(`lastRestore recorded applied=true (${savedState.lastRestore.reason})`)
  : fail(`lastRestore was ${JSON.stringify(savedState.lastRestore)}`);

for (const dispose of disposers) {
  try {
    dispose();
  } catch {
    /* ignore */
  }
}
await sleep(300);
console.log(process.exitCode ? 'RESULT: FAILED' : 'RESULT: ALL PASS');
process.exit(process.exitCode ?? 0);
