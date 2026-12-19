/**
 * Hot-reload guard test.
 *
 * When the plugin is (re)loaded inside an app that has been running for a while,
 * restoring the remembered geometry would move a window the user is working in.
 * The plugin must recognise that case and never touch the window.
 */
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const profile = await mkdtemp(path.join(tmpdir(), 'window-bounds-skip-'));
const fakeState = path.join(profile, 'fake-agent.json');
const fakeAgent = fileURLToPath(new URL('./fake-agent.mjs', import.meta.url));

await writeFile(
  path.join(profile, 'window-bounds.json'),
  JSON.stringify({
    version: 2,
    settings: { restoreOnStart: true, rememberManual: true },
    saved: { x: 160, y: 66, width: 1600, height: 900, savedAt: new Date().toISOString() },
    lastRestore: null,
  }),
  'utf8',
);

await writeFile(
  fakeState,
  JSON.stringify(
    {
      visible: true,
      // The app has been open for ten minutes: this is a hot reload.
      startedAt: new Date(Date.now() - 600000).toISOString(),
      bounds: { x: 12, y: 34, width: 1234, height: 777 },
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

const disposers = [];
const ctx = {
  get(name) {
    if (name === 'webServer') {
      return { register: () => () => {} };
    }
    return null;
  },
  effect(fn) {
    disposers.push(fn());
  },
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const fail = (message) => {
  console.error(`FAIL ${message}`);
  process.exitCode = 1;
};
const pass = (message) => console.log(`PASS ${message}`);

apply(ctx);
await sleep(2500);

const fake = JSON.parse(await readFile(fakeState, 'utf8'));
const sets = fake.calls.filter((call) => call.action === 'set');
sets.length === 0
  ? pass('a hot reload never moves the window')
  : fail(`the plugin moved the window ${sets.length} time(s): ${JSON.stringify(sets)}`);

fake.bounds.width === 1234 && fake.bounds.height === 777
  ? pass('the window kept its current geometry')
  : fail(`the window geometry changed to ${JSON.stringify(fake.bounds)}`);

const savedState = JSON.parse(await readFile(path.join(profile, 'window-bounds.json'), 'utf8'));
savedState.lastRestore?.reason === 'stale-launch'
  ? pass('lastRestore recorded reason=stale-launch')
  : fail(`lastRestore was ${JSON.stringify(savedState.lastRestore)}`);

for (const dispose of disposers) {
  try {
    dispose();
  } catch {
    /* ignore */
  }
}
await sleep(200);
console.log(process.exitCode ? 'RESULT: FAILED' : 'RESULT: ALL PASS');
process.exit(process.exitCode ?? 0);
