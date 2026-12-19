/**
 * Watcher → remember → persist test.
 *
 * Mounts the Host half against a temporary profile and the fake agent. Once the
 * startup state machine has settled on the already-remembered geometry, the
 * fake window is moved twice (as a user drag/resize would). The watcher has to
 * notice each change and persist it, debounced, to window-bounds.json.
 */
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const profile = await mkdtemp(path.join(tmpdir(), 'window-bounds-watch-'));
const fakeState = path.join(profile, 'fake-agent.json');
const fakeAgent = fileURLToPath(new URL('./fake-agent.mjs', import.meta.url));
const stateFile = path.join(profile, 'window-bounds.json');
const SAVED = { x: 240, y: 66, width: 1440, height: 900 };

await writeFile(
  stateFile,
  JSON.stringify({
    version: 2,
    settings: { restoreOnStart: true, rememberManual: true },
    saved: { ...SAVED, maximized: false, savedAt: new Date(Date.now() - 60000).toISOString() },
    lastRestore: null,
  }),
  'utf8',
);

await writeFile(
  fakeState,
  JSON.stringify(
    {
      visible: true,
      startedAt: new Date().toISOString(),
      bounds: { ...SAVED },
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
    if (name === 'webServer') return { register: () => () => {} };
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
const readFake = async () => JSON.parse(await readFile(fakeState, 'utf8'));
const readState = async () => JSON.parse(await readFile(stateFile, 'utf8'));
const waitFor = async (predicate, timeoutMs) => {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if (await predicate()) return true;
    if (Date.now() > deadline) return false;
    await sleep(120);
  }
};

try {
  apply(ctx);

  // 1. The startup state machine settles because the window is already at the
  //    remembered geometry; only after that is manual remembering allowed.
  const settled = await waitFor(async () => (await readState()).lastRestore !== null, 8000);
  const afterBoot = await readState();
  settled && afterBoot.lastRestore?.applied === true && afterBoot.lastRestore?.reason === 'already-placed'
    ? pass('startup restore settled on the already-remembered geometry')
    : fail(`startup restore did not settle as expected: ${JSON.stringify(afterBoot.lastRestore)}`);

  // The watcher emits its first `ready` on its first poll and the plugin uses
  // that as the baseline snapshot; wait for it before moving the window so the
  // change is reported as a `change` event, not as the initial baseline.
  await sleep(1500);

  // 2. A manual resize (simulated by changing the fake window in place, the way
  //    a watcher event reports it, not by calling the set action ourselves).
  const firstMove = { x: 420, y: 160, width: 1150, height: 740 };
  let fake = await readFake();
  fake.bounds = { ...firstMove };
  await writeFile(fakeState, JSON.stringify(fake, null, 2), 'utf8');

  const firstPersisted = await waitFor(async () => {
    const saved = (await readState()).saved;
    return saved && saved.x === firstMove.x && saved.y === firstMove.y && saved.width === firstMove.width && saved.height === firstMove.height;
  }, 8000);
  firstPersisted
    ? pass(`manual change persisted: ${firstMove.width} × ${firstMove.height} @ (${firstMove.x}, ${firstMove.y})`)
    : fail(`first manual change was not persisted: ${JSON.stringify((await readState()).saved)}`);

  const firstSaved = (await readState()).saved;
  afterBoot.saved?.savedAt !== firstSaved?.savedAt && firstPersisted
    ? pass('savedAt moved forward with the new geometry')
    : fail('savedAt was not refreshed');

  // 3. A second manual change must be picked up as well.
  const secondMove = { x: 300, y: 100, width: 1320, height: 860 };
  fake = await readFake();
  fake.bounds = { ...secondMove };
  await writeFile(fakeState, JSON.stringify(fake, null, 2), 'utf8');

  const secondPersisted = await waitFor(async () => {
    const saved = (await readState()).saved;
    return saved && saved.x === secondMove.x && saved.y === secondMove.y && saved.width === secondMove.width && saved.height === secondMove.height;
  }, 8000);
  secondPersisted
    ? pass(`second manual change persisted: ${secondMove.width} × ${secondMove.height} @ (${secondMove.x}, ${secondMove.y})`)
    : fail(`second manual change was not persisted: ${JSON.stringify((await readState()).saved)}`);

  // 4. Remembering a manual change must not rewrite the user's settings.
  const finalState = await readState();
  finalState.settings.restoreOnStart === true && finalState.settings.rememberManual === true
    ? pass('settings were left untouched')
    : fail(`settings changed unexpectedly: ${JSON.stringify(finalState.settings)}`);
} finally {
  for (const dispose of disposers) {
    try {
      dispose();
    } catch {
      /* ignore */
    }
  }
  await sleep(200);
}

console.log(process.exitCode ? 'RESULT: FAILED' : 'RESULT: ALL PASS');
process.exit(process.exitCode ?? 0);
